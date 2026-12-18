import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { GLOBAL_VERSION, FUNCTION_IDS, corsHeaders, createHealthResponse } from "../_shared/config.ts";
import { buildCallContext, getTasksForWindow, WINDOW_RANGES } from "../_shared/call-context-builder.ts";
import {
  normalizeChannels,
  channelResultKey,
  summarizeDelivery,
} from "../_shared/notification-channels.ts";
import { renderScheduledCall, containsCallScript, CallScriptLeakError } from "../_shared/digest-content.ts";
import { renderBriefingBody, renderBriefingHtml, nextDays } from "./notification-body.ts";
import { irisWindowRequest } from "./iris-window.ts";
import { loadOwedReplies, type OwedReplies } from "../_shared/digest-source-owed-replies.ts";
import { batchLine } from "./batch-line.ts";
import { localDateToUtcBounds } from "../_shared/timezone.ts";
import { DEADLINE_REMINDER_TYPE, deliveryChannelsFor, wantsChat, nagPushFailed, nagEmailFailed, nagDeliveredUpdate, nagHuddleAlarmBody } from "../_shared/deadline-reminders.ts";
import { meetingRecordPushFields } from "../_shared/meeting-record-link.ts";

// Notification types that become the phone's full-screen alarm (channel `calendar_events`).
// `deadline_reminder` (the hourly "time card" nag) is an alarm too, but NOT a task_start_* type, so the
// unscheduled-start skip below never drops it (deadline reminders H2 / AC-D5).
const ALARM_TYPES = ['calendar_event_reminder', 'task_start_now', 'task_start_reminder', 'deadline_reminder'];
// Mirrors src/utils/alarmDeepLink.ts: single-task alarms open that task, others the calendar.
const alarmDeepLink = (taskId: string | null | undefined) => (taskId ? `/calendar?task=${taskId}` : '/calendar');

// Version derived from centralized config
const DELIVERY_VERSION = `${GLOBAL_VERSION}-${FUNCTION_IDS.DELIVERY}`;

// Parse agenda items from context for tracking during the call
function parseAgendaFromContext(context: string): Array<{ index: number; text: string; status: string }> {
  const agenda: Array<{ index: number; text: string; status: string }> = [];
  
  const lines = context.split('\n');
  let itemIndex = 0;
  
  for (const line of lines) {
    const trimmed = line.trim();
    const match = trimmed.match(/^(\d+)[.)\s]+(.+)$/);
    if (match) {
      agenda.push({
        index: itemIndex++,
        text: match[2].trim(),
        status: 'pending'
      });
    }
  }
  
  console.log(`📋 Parsed ${agenda.length} agenda items from context`);
  return agenda;
}

// Schedule the next occurrence of a call after it's been delivered
async function scheduleNextOccurrence(supabaseClient: any, userId: string, callConfig: any): Promise<void> {
  try {
    const callTime = callConfig.call_time;
    const timezone = callConfig.timezone || 'America/New_York';
    const commsMode = callConfig.comms_mode || 'phone';
    const daysOfWeek = callConfig.days_of_week || null;

    const { error } = await supabaseClient.rpc('schedule_next_call', {
      p_user_id: userId,
      p_call_id: callConfig.call_id,
      p_call_name: callConfig.call_name,
      p_call_time: callTime,
      p_call_context: callConfig.context || '',
      p_timezone: timezone,
      p_comms_mode: commsMode,
      p_days_of_week: daysOfWeek
    });

    if (error) {
      console.error(`Failed to schedule next occurrence for ${callConfig.call_name}:`, error);
    } else {
      console.log(`📅 Scheduled next occurrence of ${callConfig.call_name} (mode: ${commsMode}, days: ${daysOfWeek ? JSON.stringify(daysOfWeek) : 'all'})`);
    }
  } catch (error) {
    console.error('Error scheduling next call occurrence:', error);
  }
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(req.url);
  
  // === HEALTH CHECK ENDPOINT ===
  if (url.searchParams.get('health') === '1') {
    return new Response(JSON.stringify({
      name: 'notification-delivery',
      version: DELIVERY_VERSION,
      timestamp: new Date().toISOString(),
      status: 'healthy'
    }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    console.log(`[DELIVERY] Version: ${DELIVERY_VERSION}`);
    console.log('Processing pending notifications...');
    
    const now = new Date();
    const instanceId = crypto.randomUUID();
    
    console.log(`Claiming notifications with instance ID: ${instanceId}`);
    
    const { data: pendingNotifications, error: fetchError } = await supabaseClient
      .rpc('claim_due_notifications', {
        claim_limit: 50,
        instance_id: instanceId
      });

    if (fetchError) {
      console.error('Error fetching pending notifications:', fetchError);
      throw fetchError;
    }

    if (!pendingNotifications || pendingNotifications.length === 0) {
      console.log('No pending notifications to process');
      return new Response(
        JSON.stringify({ success: true, processed: 0, message: 'No pending notifications' }),
        { 
          status: 200, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    console.log(`Claimed ${pendingNotifications.length} notifications for processing`);
    
    console.log('📋 Claimed notifications:');
    for (const notif of pendingNotifications) {
      console.log(`  - ID: ${notif.id}, Type: ${notif.notification_type}, Scheduled: ${notif.scheduled_for}, Title: "${notif.title}"`);
    }
    
    const scheduledCallNotifications = pendingNotifications.filter(
      (n: any) => n.notification_type === 'scheduled_call'
    );
    const scheduledChatNotifications = pendingNotifications.filter(
      (n: any) => n.notification_type === 'scheduled_chat'
    );
    const regularNotifications = pendingNotifications.filter(
      (n: any) => n.notification_type !== 'scheduled_call' && n.notification_type !== 'scheduled_chat'
    );

    let delivered = 0;
    let failed = 0;
    // Partial fan-outs are counted separately so a run summary can never present
    // "some channels silently dropped" as a clean delivery.
    let partial = 0;

    // Process scheduled_call notifications separately
    for (const callNotification of scheduledCallNotifications) {
      try {
        const userId = callNotification.user_id;
        console.log(`📞 Processing scheduled call for user ${userId}: "${callNotification.title}"`);

        let callConfig: any;
        try {
          callConfig = JSON.parse(callNotification.body);
        } catch {
          callConfig = { call_id: 'custom', context: callNotification.body };
        }

        // Live lookup: read commsMode from user_scheduling_prefs, not the stale notification body
        const { data: userPrefs } = await supabaseClient
          .from('user_scheduling_prefs')
          .select('timezone, scheduled_calls')
          .eq('user_id', userId)
          .maybeSingle();

        const liveCall = (userPrefs?.scheduled_calls ?? [])
          .find((c: any) => c.id === callConfig.call_id);

        // Multi-select delivery. `commsModes` (array) is the new shape; `commsMode`
        // (scalar) is what every EXISTING row stores, so it stays the fallback and no
        // migration is required -- an old row keeps behaving exactly as before.
        const VALID_MODES = ['phone', 'app_message', 'slack', 'email'];
        const rawModes: unknown[] =
          Array.isArray(liveCall?.commsModes) && liveCall.commsModes.length > 0
            ? liveCall.commsModes
            : Array.isArray(callConfig.comms_modes) && callConfig.comms_modes.length > 0
              ? callConfig.comms_modes
              : [liveCall?.commsMode ?? callConfig.comms_mode ?? 'phone'];
        const commsModes: string[] = [];
        for (const m of rawModes) {
          if (typeof m === 'string' && VALID_MODES.includes(m) && !commsModes.includes(m)) commsModes.push(m);
        }
        if (commsModes.length === 0) commsModes.push('phone');
        // Retained for logging and for scheduleNextOccurrence, which preserves the scalar.
        const commsMode = commsModes[0];
        console.log(`📞 Scheduled call commsModes (live): ${JSON.stringify(commsModes)} (body had: ${callConfig.comms_mode || callConfig.comms_modes || '?'})`);

        // Day-of-week guard: skip if today is not in the allowed days
        if (callConfig.days_of_week && Array.isArray(callConfig.days_of_week) && callConfig.days_of_week.length > 0) {
          const tz = callConfig.timezone || 'America/New_York';
          const nowStr = new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: tz });
          const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
          const todayNum = dayMap[nowStr.slice(0, 3)];

          if (todayNum !== undefined && !callConfig.days_of_week.includes(todayNum)) {
            console.log(`⏭️ Skipping "${callConfig.call_name}": today is day ${todayNum}, allowed: [${callConfig.days_of_week}]`);
            await supabaseClient
              .from('scheduled_notifications')
              .update({
                delivered_at: new Date().toISOString(),
                failure_reason: 'wrong_day_of_week'
              })
              .eq('id', callNotification.id);
            await scheduleNextOccurrence(supabaseClient, userId, callConfig);
            continue;
          }
        }

        // Per-channel outcomes, keyed the same way send-unified-notification keys its
        // channelResults, so the shared summarizeDelivery() reads them without a second
        // result shape existing anywhere.
        const channelResults: Record<string, { success: boolean; error?: string }> = {};
        const attemptedChannels: string[] = [];
        const recordChannel = (mode: string, success: boolean, error?: unknown) => {
          const canonical = normalizeChannels([mode])[0];
          if (!canonical) return;
          if (!attemptedChannels.includes(canonical)) attemptedChannels.push(canonical);
          const msg = error instanceof Error ? error.message : error ? String((error as any)?.message ?? error) : undefined;
          channelResults[channelResultKey(canonical)] = { success, error: success ? undefined : (msg || 'delivery failed') };
        };

        // window_morning is handled by FocusView's DailyReviewModal — only send a push to wake the phone.
        const callId = callConfig.call_id || '';
        const isWindowMorning = callId === 'window_morning' || callId === 'morning_standup';

        if (commsModes.includes('app_message') && isWindowMorning) {
          console.log(`🌅 window_morning: sending push-only (modal handles content in app)`);
          const { error: pushError } = await supabaseClient.functions.invoke('send-push-notification', {
            body: {
              userId,
              title: callConfig.call_name || 'Good morning',
              body: 'Your daily review is ready. Open the app to see today\'s schedule.',
              data: { type: 'morning_review', deepLink: '/tasks' },
            },
          });
          if (pushError) {
            console.error(`🌅 Morning push failed for user ${userId}:`, pushError);
            recordChannel('app_message', false, pushError);
          } else {
            console.log(`✅ Morning push delivered for user ${userId}`);
            recordChannel('app_message', true);
          }

        } else if (commsModes.includes('app_message')) {
          console.log(`💬 Routing scheduled call to app chat for user ${userId}`);

          const { data: chatResult, error: chatError } = await supabaseClient.functions.invoke('send-chat-message', {
            body: {
              userId,
              generateFromContext: {
                callType: callConfig.call_id || 'custom',
                context: callConfig.context || ''
              },
              sendPush: true
            }
          });

          if (chatError) {
            console.error(`💬 App chat delivery failed for user ${userId}:`, chatError);
            recordChannel('app_message', false, chatError);
          } else {
            console.log(`✅ App chat delivered successfully for user ${userId}: ${callNotification.title}`);
            recordChannel('app_message', true);
          }
        }

        // Slack/email fan out together through the EXISTING send-unified-notification
        // fan-out -- one invoke carrying every selected channel, not one invoke each and
        // not a second fan-out.
        const unifiedModes = commsModes.filter((m) => m === 'slack' || m === 'email');
        if (unifiedModes.length > 0) {
          // CANONICAL channel names. Previously this sent lowercase `[commsMode]`, which
          // matched none of send-unified-notification's branches ('SLACK' :831 etc).
          const unifiedChannels = normalizeChannels(unifiedModes);
          console.log(`📧 Routing scheduled call to ${JSON.stringify(unifiedChannels)} for user ${userId}`);

          // BUILD THE BRIEFING. The window comes from the script's own `[WINDOW:x]` marker, which
          // is what the nightly builder already keys placement on, so email sees exactly the
          // tasks the scheduler placed rather than a second, divergent query.
          const briefingTz = userPrefs?.timezone || callConfig.timezone || 'America/New_York';
          const briefingWindow = String(callConfig.context || '').match(/\[WINDOW:(\w+)\]/i)?.[1]?.toLowerCase() || '';
          let briefingTasks: any[] = [];
          try {
            briefingTasks = await getTasksForWindow(supabaseClient, userId, briefingWindow, briefingTz);
          } catch (e) {
            // NON-FATAL on purpose: a briefing without the list still beats no notification, and
            // renderBriefingBody says "Nothing is scheduled for this window" rather than going
            // silent. Never let a task-query hiccup suppress the whole send.
            console.error('📧 briefing task fetch failed (sending without the list):', e);
          }

          // TODAY'S MEETINGS + THE NEXT 7 DAYS (owner, 2026-10-15: "show the window, rest of the
          // day, and then the next 7 days following (as available)"). Read from
          // external_calendar_events -- the table the meetings digest and the app read -- after a
          // best-effort delta sync so an event added this morning is not missed (the only other
          // syncs are nightly and on app open). ONE read spanning both ranges, split locally. A
          // failed read is SAID in the email (meetingsError), never rendered as an empty calendar.
          let briefingMeetings: any[] | undefined;
          let briefingUpcomingMeetings: any[] | undefined;
          let briefingUpcomingLabel: string | undefined;
          let briefingMeetingsError: string | null = null;
          try {
            const { error: syncErr } = await supabaseClient.functions.invoke('calendar-delta-sync', { body: { user_id: userId } });
            if (syncErr) console.error('📧 pre-briefing calendar sync failed (reading stored events):', syncErr);
            const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: briefingTz }).format(new Date());
            const { start: dayStart, end: dayEnd } = localDateToUtcBounds(localDay, briefingTz);
            const week = nextDays(localDay, 7);
            const { start: weekStart } = localDateToUtcBounds(week.start, briefingTz);
            const { end: weekEnd } = localDateToUtcBounds(week.end, briefingTz);
            const { data: evs, error: evErr } = await supabaseClient
              .from('external_calendar_events')
              .select('title, start_time, end_time, location, is_all_day, show_as')
              .eq('user_id', userId)
              .gt('end_time', dayStart)
              .lt('start_time', weekEnd)
              .order('start_time', { ascending: true });
            if (evErr) throw evErr;
            // `free` blocks are availability markers, not appointments.
            const all = (evs ?? []).filter((e: any) => String(e?.show_as ?? '').toLowerCase() !== 'free');
            const t = (iso: string) => new Date(iso).getTime();
            briefingMeetings = all.filter((e: any) => t(e.start_time) < t(dayEnd));
            briefingUpcomingMeetings = all.filter((e: any) => t(e.start_time) >= t(weekStart));
            briefingUpcomingLabel = week.label;
          } catch (e) {
            console.error('📧 briefing meetings fetch failed:', e);
            briefingMeetingsError = e instanceof Error ? e.message : String((e as any)?.message ?? e);
          }

          // EVERY TASK SCHEDULED TODAY AND IN THE NEXT 7 DAYS (owner, 2026-10-15: "Where
          // are the tasks scheduled for that day? they are missing from that day forward"). The
          // window list above only covers this call's own window (06:00-09:00 for Morning
          // Kickstart), so an 11-task day read "Nothing is scheduled". Separate try: a task-query
          // failure must not hide the meetings, and vice versa.
          let briefingTodayTasks: any[] | undefined;
          let briefingUpcomingTasks: any[] | undefined;
          try {
            const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: briefingTz }).format(new Date());
            const { start: dayStart, end: dayEnd } = localDateToUtcBounds(localDay, briefingTz);
            const week = nextDays(localDay, 7);
            const { start: weekStart } = localDateToUtcBounds(week.start, briefingTz);
            const { end: weekEnd } = localDateToUtcBounds(week.end, briefingTz);
            const { data: ts, error: tErr } = await supabaseClient
              .from('tasks')
              .select('title, start_time, status, category')
              .eq('user_id', userId)
              .gte('start_time', dayStart)
              .lt('start_time', weekEnd)
              .neq('status', 'DONE')
              .order('start_time', { ascending: true });
            if (tErr) throw tErr;
            const t = (iso: string) => new Date(iso).getTime();
            briefingTodayTasks = (ts ?? []).filter((x: any) => t(x.start_time) < t(dayEnd));
            briefingUpcomingTasks = (ts ?? []).filter((x: any) => t(x.start_time) >= t(weekStart));
            if (!briefingUpcomingLabel) briefingUpcomingLabel = week.label;
          } catch (e) {
            // Non-fatal: the renderer falls back to the window list when tasks are undefined.
            console.error('📧 briefing day/week task fetch failed (falling back to the window list):', e);
          }

          // "YOU STILL OWE" (owner-approved option A, 2026-12-18): replies the owner still owes,
          // from Huddle. WINDOW calls only -- the same set Iris's window brief fires for below.
          // Fully best-effort: loadOwedReplies returns null on no integration, no email, a 5s
          // timeout, any Huddle error or an empty list, and the renderers then omit the section
          // entirely (the email is byte-identical to one without it). The outer try is belt and
          // braces so a profile-read throw can never cost the owner the briefing.
          let briefingOwedReplies: OwedReplies | null = null;
          if (String(callConfig.call_id || '').startsWith('window_')) {
            try {
              const { data: owedProf } = await supabaseClient
                .from('profiles').select('email').eq('user_id', userId).maybeSingle();
              briefingOwedReplies = await loadOwedReplies({ userEmail: owedProf?.email, timeZone: briefingTz });
            } catch (e) {
              console.error('📧 owed-replies fetch skipped:', e instanceof Error ? e.message : e);
            }
          }

          const briefingInput = {
            callName: callConfig.call_name || callNotification.title,
            context: callConfig.context || '',
            tasks: briefingTasks,
            meetings: briefingMeetings,
            upcomingMeetings: briefingUpcomingMeetings,
            upcomingLabel: briefingUpcomingLabel,
            todayTasks: briefingTodayTasks,
            upcomingTasks: briefingUpcomingTasks,
            // This call's own window in local hours (morning = 6-9, business_hours = 9-17, ...),
            // from the same WINDOW_RANGES the phone path uses. Null for a call with no [WINDOW:x].
            window: WINDOW_RANGES[briefingWindow]
              ? { name: briefingWindow, ...WINDOW_RANGES[briefingWindow] }
              : null,
            meetingsError: briefingMeetingsError,
            timezone: briefingTz,
            owedReplies: briefingOwedReplies,
          };
          let briefingBody = renderBriefingBody(briefingInput);
          // The same briefing as a rich HTML email (owner, 2026-10-15: "It should be a rich clean
          // email format"). Drawn from the same timeline model as the text, so they cannot disagree.
          // Null when there is no timeline; the plain-text body is always sent alongside it.
          let briefingHtml: string | null = null;
          try {
            briefingHtml = renderBriefingHtml({
              ...briefingInput,
              dateLabel: new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: briefingTz }),
            });
          } catch (e) {
            console.error('📧 HTML briefing render failed (sending plain text only):', e);
          }
          // FAILS CLOSED, and this is the guard that must never be removed: if the stripper ever
          // misses and the voice script survives into a read channel, fall back to the bare
          // one-line render rather than mail the user "BRANCH 1... Greet: Hello Sir." A thin
          // email is a disappointment; a leaked script is the defect main's renderer existed to
          // prevent, and restoring the richer body must not quietly undo that.
          if (containsCallScript(briefingBody)) {
            console.error(`📧 ${new CallScriptLeakError('email').message} — falling back to the one-line render`);
            briefingBody = renderScheduledCall({
              callName: callConfig.call_name || callNotification.title,
              context: callConfig.context || '',
              channel: 'email',
            }).body;
          }

          const { data: unifiedResult, error: unifiedError } = await supabaseClient.functions.invoke('send-unified-notification', {
            body: {
              userId,
              taskId: null,
              title: callConfig.call_name || callNotification.title,
              // `callConfig.context` is the PHONE SCRIPT ("BRANCH 1... Greet: Hello Sir"), so it
              // must never reach a read channel verbatim. But the fix for that was ALSO the bug:
              // `renderScheduledCall` returns literally `${subject}.` for every read channel
              // (digest-content.ts:608), so the owner's 8am email read, in full, "Time for your
              // morning kickstart." -- one sentence, no data, measured 2026-09-14 across four
              // real emails. Stripping the script is necessary; sending NOTHING in its place
              // makes the notification pointless.
              //
              // renderBriefingBody (notification-body.ts, commit fb80729) is the renderer that
              // was written for exactly this and was orphaned in the 09-13 merge -- it survived
              // in the repo with ZERO callers. It opens with the same sentence, appends the
              // guidance with the voice script stripped, and then lists the window's REAL tasks
              // with times, or says plainly that nothing is scheduled.
              body: briefingBody,
              // Rich HTML for the EMAIL channel only (Slack keeps the text body). Dropped whenever
              // the text fell back to the one-line render, so the two never disagree.
              ...(briefingHtml && !containsCallScript(briefingHtml) && !containsCallScript(briefingBody)
                ? { html: briefingHtml }
                : {}),
              channels: unifiedChannels
            }
          });

          // `functions.invoke` sets `error` only on a non-2xx, and a PARTIAL fan-out
          // returns 2xx -- so the absence of `unifiedError` is NOT evidence of delivery.
          // Read the per-channel results out of the body instead.
          const unifiedSummary = summarizeDelivery(
            unifiedChannels,
            (unifiedResult as any)?.channelResults,
            unifiedError ? (unifiedError.message || String(unifiedError)) : null,
          );
          console.log(`📧 unified outcome=${unifiedSummary.outcome} (${unifiedSummary.reason})`);
          for (const c of unifiedSummary.perChannel) {
            if (!attemptedChannels.includes(c.channel)) attemptedChannels.push(c.channel);
            channelResults[channelResultKey(c.channel)] = { success: c.success, error: c.error };
          }
        }

        if (commsModes.includes('phone')) {
          // === PHONE CALL DELIVERY (default) ===
          const { data: profile } = await supabaseClient
            .from('profiles')
            .select('phone, preferred_greeting')
            .eq('user_id', userId)
            .maybeSingle();

          const FALLBACK_PHONE = '+14434150606';
          let phoneNumber = profile?.phone;
          
          if (!phoneNumber) {
            console.log(`📞 User ${userId}: No phone in profile, using fallback: ${FALLBACK_PHONE}`);
            phoneNumber = FALLBACK_PHONE;
          }

          // Use shared buildCallContext — full window-aware context with task lists + topic groups
          const context = await buildCallContext(
            { callType: callConfig.call_id, context: callConfig.context, name: callConfig.call_name },
            userId,
            Deno.env.get('SUPABASE_URL')!,
            Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
            profile?.preferred_greeting || 'Sir'
          );
          
          const agenda = parseAgendaFromContext(context);

          // === PRE-CONNECT ARCHITECTURE ===
          console.log(`📞 Pre-connecting OpenAI session for user ${userId}...`);
          
          const { data: preConnectResult, error: preConnectError } = await supabaseClient.functions.invoke(
            'twilio-realtime-bridge',
            {
              body: {
                mode: 'pre-connect',
                userId,
                context,
                agenda,
                timezone: userPrefs?.timezone || 'America/New_York',
                phoneNumber
              }
            }
          );

          let callResult: any;
          let callError: any;

          if (preConnectError || !preConnectResult?.sessionId) {
            console.error(`⚠️ Pre-connect failed, falling back to live greeting:`, preConnectError);
            
            console.log(`📞 [INVOKE] twilio-voice-handler with action=trigger-call (fallback)`);
            const fallbackResult = await supabaseClient.functions.invoke('twilio-voice-handler', {
              body: {
                action: 'trigger-call',
                userId,
                context,
                phoneNumber,
              }
            });
            callResult = fallbackResult.data;
            callError = fallbackResult.error;
          } else {
            console.log(`✅ Pre-connected session: ${preConnectResult.sessionId}`);
            console.log(`🎙️ Greeting cached (${preConnectResult.audioBytes || 0} bytes): "${(preConnectResult.greetingText || '').substring(0, 50)}..."`);
            
            console.log(`📞 [INVOKE] twilio-voice-handler with action=trigger-call-with-session, sessionId=${preConnectResult.sessionId}`);
            const sessionCallResult = await supabaseClient.functions.invoke('twilio-voice-handler', {
              body: {
                action: 'trigger-call-with-session',
                userId,
                phoneNumber,
                sessionId: preConnectResult.sessionId,
                cachedAudioBase64: preConnectResult.audioBase64,
                greetingText: preConnectResult.greetingText,
                agenda: preConnectResult.agenda,
                context,
                timezone: userPrefs?.timezone || 'America/New_York'
              }
            });
            callResult = sessionCallResult.data;
            callError = sessionCallResult.error;
          }

          if (callError) {
            recordChannel('phone', false, callError);
          } else {
            recordChannel('phone', true);
          }
        }

        // Update notification status from the PER-CHANNEL truth.
        // Stored-row invariant: a clean success is `failure_reason IS NULL`. A partial
        // delivery keeps delivered_at (something did reach the user) but ALWAYS carries a
        // non-null failure_reason naming the channels that did not, so no query can read a
        // partial as a success. Previously this branched on `deliveryError` alone, which a
        // 2xx-partial never set.
        const summary = summarizeDelivery(attemptedChannels, channelResults, null);

        if (summary.outcome === 'failed') {
          console.error(`📞 Delivery FAILED for user ${userId}: ${summary.reason}`);
          await supabaseClient
            .from('scheduled_notifications')
            .update({
              failed_at: new Date().toISOString(),
              failure_reason: summary.reason.slice(0, 500)
            })
            .eq('id', callNotification.id);
          failed++;
        } else if (summary.outcome === 'partial') {
          console.warn(`⚠️ PARTIAL delivery for user ${userId}: ${summary.reason}`);
          await supabaseClient
            .from('scheduled_notifications')
            .update({
              delivered_at: new Date().toISOString(),
              failure_reason: `partial: ${summary.reason}`.slice(0, 500)
            })
            .eq('id', callNotification.id);
          partial++;
        } else {
          console.log(`✅ Delivery successful for user ${userId}: ${callNotification.title} (modes: ${JSON.stringify(commsModes)})`);
          await supabaseClient
            .from('scheduled_notifications')
            .update({
              delivered_at: new Date().toISOString(),
              failure_reason: null
            })
            .eq('id', callNotification.id);
          delivered++;
        }

        // Iris's matching message for this WINDOW (owner, 2026-10-15: "a similar message ... for each
        // window as they pop up"). In the background via waitUntil, so a slow or failed Huddle call can
        // never delay or fail the email above; Huddle's per-window-per-day turn key makes a retry a no-op.
        try {
          const { data: prof } = await supabaseClient
            .from('profiles').select('email').eq('user_id', userId).maybeSingle();
          const irisReq = irisWindowRequest(
            callConfig.call_id || '', callConfig.context || '', prof?.email,
            userPrefs?.timezone || callConfig.timezone || 'America/New_York', WINDOW_RANGES,
          );
          const secret = (Deno.env.get('JOURNEY_PROXY_TOKEN') ?? '').trim();
          if (irisReq && secret) {
            const syncUrl = Deno.env.get('HUDDLE_SYNC_URL') ?? 'https://icy-flower-0f415200f.7.azurestaticapps.net/api/public/tasks-sync';
            const briefUrl = syncUrl.replace(/\/api\/public\/tasks-sync$/, '/api/public/run-schedule-brief');
            const p = fetch(briefUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-webhook-secret': secret },
              body: JSON.stringify(irisReq),
            })
              .then(async (r) => console.log(`🗣️ Iris window brief (${irisReq.window?.name ?? 'morning'}): HTTP ${r.status} ${(await r.text()).slice(0, 200)}`))
              .catch((e) => console.error('🗣️ Iris window brief failed:', e instanceof Error ? e.message : e));
            const er = (globalThis as any).EdgeRuntime;
            if (er?.waitUntil) er.waitUntil(p); else await p;
          }
        } catch (e) {
          console.error('🗣️ Iris window brief skipped:', e instanceof Error ? e.message : e);
        }

        // Schedule the next occurrence for tomorrow (preserves comms_mode)
        await scheduleNextOccurrence(supabaseClient, userId, callConfig);

      } catch (error) {
        console.error(`Failed to process scheduled call ${callNotification.id}:`, error);
        
        await supabaseClient
          .from('scheduled_notifications')
          .update({
            failed_at: new Date().toISOString(),
            failure_reason: error instanceof Error ? error.message : 'Unknown error'
          })
          .eq('id', callNotification.id);
        
        failed++;
      }
    }

    // Process scheduled_chat notifications
    for (const chatNotification of scheduledChatNotifications) {
      try {
        const userId = chatNotification.user_id;
        console.log(`💬 Processing scheduled chat for user ${userId}: "${chatNotification.title}"`);
        
        const metadata = chatNotification.metadata || {};
        
        const { data: chatResult, error: chatError } = await supabaseClient.functions.invoke('send-chat-message', {
          body: {
            userId,
            message: metadata.message,
            generateFromContext: metadata.message 
              ? undefined 
              : { callType: 'custom', context: metadata.context || 'scheduled check-in' },
            sendPush: true,
            assistantId: metadata.assistantId
          }
        });
        
        if (chatError) {
          console.error(`💬 Chat failed for user ${userId}:`, chatError);
          
          await supabaseClient
            .from('scheduled_notifications')
            .update({
              failed_at: new Date().toISOString(),
              failure_reason: chatError.message || 'Chat delivery failed'
            })
            .eq('id', chatNotification.id);
          
          failed++;
        } else {
          console.log(`✅ Chat delivered successfully for user ${userId}`);
          
          await supabaseClient
            .from('scheduled_notifications')
            .update({
              delivered_at: new Date().toISOString(),
              failure_reason: null
            })
            .eq('id', chatNotification.id);
          
          delivered++;
        }
      } catch (error) {
        console.error(`Failed to process scheduled chat ${chatNotification.id}:`, error);
        
        await supabaseClient
          .from('scheduled_notifications')
          .update({
            failed_at: new Date().toISOString(),
            failure_reason: error instanceof Error ? error.message : 'Unknown error'
          })
          .eq('id', chatNotification.id);
        
        failed++;
      }
    }

    // Process regular notifications (existing logic)
    if (regularNotifications.length > 0) {
      // Group notifications by user and check for quiet hours batching
      const userBatches = new Map();
      
      for (const notification of regularNotifications) {
        const userId = notification.user_id;
        
        if (notification.queued_during_quiet) {
          const summaryKey = `${userId}_daily_summary`;
          if (!userBatches.has(summaryKey)) {
            userBatches.set(summaryKey, []);
          }
          userBatches.get(summaryKey).push(notification);
        } else if (ALARM_TYPES.includes(notification.notification_type)) {
          // Alarms are NEVER batched. A batch of 2+ becomes a `batched_reminders` push on `messages`
          // with taskId:null, so the phone shows no full-screen alarm and no Done/Doing — and a Done
          // that can't reach the task means the task rolls forward and alarms again tomorrow.
          // Back-to-back tasks (B starts as C's 15-min warning fires) hit this every day.
          userBatches.set(`${userId}_alarm_${notification.id}`, [notification]);
        } else {
          const batchKey = `${userId}_${Math.floor(new Date(notification.scheduled_for).getTime() / (2 * 60 * 1000))}`;
          if (!userBatches.has(batchKey)) {
            userBatches.set(batchKey, []);
          }
          userBatches.get(batchKey).push(notification);
        }
      }

      console.log(`Grouped into ${userBatches.size} batches`);

      for (const [batchKey, batchNotifications] of userBatches) {
        try {
          const userId = batchNotifications[0].user_id;
          const notificationIds = batchNotifications.map((n: any) => n.id);
          
          console.log(`📦 Processing batch for user ${userId} with ${batchNotifications.length} notifications:`);
          for (const notif of batchNotifications) {
            console.log(`  - ${notif.notification_type} @ ${notif.scheduled_for}: "${notif.title}"`);
          }
          
          const tasksToCheck = batchNotifications
            .filter((n: any) => n.task_id)
            .map((n: any) => n.task_id);
          
          let taskDetails: Record<string, { start_time: string | null; end_time: string | null; estimate_minutes: number | null; title: string }> = {};
          
          if (tasksToCheck.length > 0) {
            const { data: tasks } = await supabaseClient
              .from('tasks')
              .select('id, status, completed_at, start_time, end_time, estimate_minutes, title, due_date')
              .in('id', tasksToCheck);

            if (tasks) {
              for (const task of tasks) {
                taskDetails[task.id] = {
                  start_time: task.start_time,
                  end_time: task.end_time,
                  estimate_minutes: task.estimate_minutes,
                  title: task.title
                };
              }
            }

            // Drop completed tasks
            const completedTaskIds = new Set(
              tasks?.filter((t: any) => t.status === 'DONE' || t.completed_at)
                .map((t: any) => t.id) || []
            );

            // Drop ANCIENT tasks: due_date < today AND start_time IS NULL
            // (these are stale assignments the nightly builder skipped — don't ping the user about them)
            let userTzForFilter = 'America/New_York';
            try {
              const { data: prefRow } = await supabaseClient
                .from('user_scheduling_prefs')
                .select('timezone')
                .eq('user_id', userId)
                .maybeSingle();
              if (prefRow?.timezone) userTzForFilter = prefRow.timezone;
            } catch {}
            const todayStrTz = new Date().toLocaleDateString('en-CA', { timeZone: userTzForFilter });
            const ancientTaskIds = new Set(
              tasks?.filter((t: any) => !t.start_time && t.due_date && String(t.due_date).slice(0, 10) < todayStrTz)
                .map((t: any) => t.id) || []
            );

            // Drop START alarms for tasks that are no longer scheduled. The nightly builder and the
            // phone's Backlog/Park buttons clear start_time; before the 2026-10-08 trigger fix their
            // task_start_* rows survived and fired full-screen alarms for tasks off the calendar.
            // The trigger now deletes them; this is the delivery-side safety net.
            const unscheduledIds = new Set(
              (tasks || []).filter((t: any) => !t.start_time).map((t: any) => t.id)
            );
            const unscheduledStartNotifIds = new Set(
              batchNotifications
                .filter((n: any) => n.task_id && unscheduledIds.has(n.task_id)
                  && (n.notification_type === 'task_start_reminder' || n.notification_type === 'task_start_now'))
                .map((n: any) => n.id)
            );
            // Deadline reminders G6 / AC-R6: a deadline-reminder occurrence task rings through its hourly
            // nag. If the nightly builder also placed it on the calendar, its START alarm is skipped so the
            // phone never rings twice for it in one hour. Fails open: a lookup error leaves the alarm alone.
            // Kept apart from unscheduledStartNotifIds so the reason is not relabelled 'task_unscheduled' and the
            // row is counted in `failed` once (verifier loop 1 #4).
            const nagOwnedStartIds = new Set<string>();
            const startAlarmTaskIds = batchNotifications
              .filter((n: any) => n.task_id && !unscheduledStartNotifIds.has(n.id)
                && (n.notification_type === 'task_start_reminder' || n.notification_type === 'task_start_now'))
              .map((n: any) => n.task_id);
            if (startAlarmTaskIds.length > 0) {
              try {
                const { data: nagRows } = await supabaseClient
                  .from('scheduled_notifications')
                  .select('task_id')
                  .eq('notification_type', DEADLINE_REMINDER_TYPE)
                  .in('task_id', startAlarmTaskIds)
                  .limit(50);
                const nagTaskIds = new Set((nagRows || []).map((r: any) => r.task_id));
                const shadowed = batchNotifications
                  .filter((n: any) => nagTaskIds.has(n.task_id)
                    && (n.notification_type === 'task_start_reminder' || n.notification_type === 'task_start_now'))
                  .map((n: any) => n.id);
                if (shadowed.length > 0) {
                  await supabaseClient
                    .from('scheduled_notifications')
                    .update({ failed_at: new Date().toISOString(), failure_reason: 'deadline_reminder_owns_alarm' })
                    .in('id', shadowed);
                  for (const id of shadowed) nagOwnedStartIds.add(id);
                  failed += shadowed.length;
                }
              } catch (e) {
                console.warn('[DELIVERY] deadline-reminder start-alarm check failed (left alarm as is):', e);
              }
            }
            if (unscheduledStartNotifIds.size > 0) {
              await supabaseClient
                .from('scheduled_notifications')
                .update({ failed_at: new Date().toISOString(), failure_reason: 'task_unscheduled' })
                .in('id', [...unscheduledStartNotifIds]);
              console.log(`⏭️ Skipped ${unscheduledStartNotifIds.size} start alarm(s) for unscheduled tasks`);
              failed += unscheduledStartNotifIds.size;
            }

            const validNotifications = batchNotifications.filter((n: any) => {
              if (unscheduledStartNotifIds.has(n.id)) return false;
              if (nagOwnedStartIds.has(n.id)) return false;
              if (n.task_id && completedTaskIds.has(n.task_id)) {
                console.log(`⏭️ Skipping notification ${n.id} - task ${n.task_id} is completed`);
                return false;
              }
              // A deadline nag's task is due on the DEADLINE day; never drop it as "ancient" (H1 / AC-D6).
              if (n.task_id && ancientTaskIds.has(n.task_id) && n.notification_type !== DEADLINE_REMINDER_TYPE) {
                console.log(`⏭️ Skipping notification ${n.id} - task ${n.task_id} is ancient (overdue, unscheduled)`);
                return false;
              }
              return true;
            });

            const skippedIds = batchNotifications
              .filter((n: any) => !unscheduledStartNotifIds.has(n.id) && !nagOwnedStartIds.has(n.id))
              .filter((n: any) => n.task_id && (completedTaskIds.has(n.task_id)
                || (ancientTaskIds.has(n.task_id) && n.notification_type !== DEADLINE_REMINDER_TYPE)))
              .map((n: any) => n.id);

            if (skippedIds.length > 0) {
              await supabaseClient
                .from('scheduled_notifications')
                .update({
                  failed_at: new Date().toISOString(),
                  failure_reason: 'Task completed or ancient'
                })
                .in('id', skippedIds);

              console.log(`❌ Marked ${skippedIds.length} notifications as failed (completed/ancient tasks)`);
              failed += skippedIds.length;
            }

            if (validNotifications.length === 0) {
              console.log('All notifications in batch were for completed/ancient tasks, skipping');
              continue;
            }

            batchNotifications.length = 0;
            batchNotifications.push(...validNotifications);
          }
          
          let title, body;
          
          const isDailySummary = batchKey.includes('daily_summary');
          
          if (batchNotifications.length === 1 && !isDailySummary) {
            title = batchNotifications[0].title;
            body = batchNotifications[0].body;
          } else {
            if (isDailySummary) {
              title = 'Daily Summary';
              body = `You have ${batchNotifications.length} reminders:\n• `;
            } else {
              title = `${batchNotifications.length} Reminders`;
              body = '• ';
            }
            
            const reminderTexts = batchNotifications.map((n: any) => batchLine(n));
            body += reminderTexts.join('\n• ');
          }

          const { data: userPrefs, error: prefsError } = await supabaseClient
            .from('notification_prefs')
            .select('channels')
            .eq('user_id', userId)
            .maybeSingle();

          const enabledChannels = userPrefs?.channels || ['PUSH'];

          // Determine the Android notification channel based on notification type
          const primaryType = batchNotifications.length === 1 ? batchNotifications[0].notification_type : 'batched_reminders';
          let androidChannel = 'task-reminders';
          if (ALARM_TYPES.includes(primaryType)) androidChannel = 'calendar_events';
          else if (primaryType === 'daily_digest' || primaryType === 'batched_reminders') androidChannel = 'messages';

          // Server-side trace for alarm-channel dispatches
          if (androidChannel === 'calendar_events') {
            supabaseClient.from('activity_log').insert({
              user_id: userId,
              activity_type: 'alarm_notification_dispatched',
              status: 'started',
              metadata: {
                primaryType,
                androidChannel,
                fcmTag: 'fcm',
                taskId: batchNotifications.length === 1 ? batchNotifications[0].task_id : null,
                notificationIds,
                batchSize: batchNotifications.length,
                title,
                timestamp: new Date().toISOString()
              }
            }).then(() => {}).catch(() => {});
          }

          // Digest types go through the chat channel so they appear in conversation history
          if (primaryType === 'daily_digest' || primaryType === 'weekly_digest') {
            console.log(`📨 Routing ${primaryType} through send-chat-message for user ${userId}`);
            await supabaseClient.functions.invoke('send-chat-message', {
              body: { userId, message: `${title}\n\n${body}`, sendPush: true },
            });
            const { error: updateError } = await supabaseClient
              .from('scheduled_notifications')
              .update({ delivered_at: new Date().toISOString(), failure_reason: null })
              .in('id', notificationIds);
            if (updateError) {
              console.error('Error updating digest notification status:', updateError);
              failed += batchNotifications.length;
            } else {
              delivered += batchNotifications.length;
            }
            continue;
          }

          const { data: pushData, error: pushError } = await supabaseClient.functions.invoke('send-push-notification', {
            body: {
              userId: userId,
              title: title,
              body: body,
              channel: androidChannel,
              data: {
                type: primaryType,
                taskId: batchNotifications.length === 1 ? batchNotifications[0].task_id : null,
                notificationIds: notificationIds,
                batchSize: batchNotifications.length,
                // A unique tag per push: without one, send-push-notification falls back to 'fcm' for
                // EVERY alarm, so the phone can't tell two alarms apart. The deep link opens the task.
                ...(batchNotifications.length === 1 ? {
                  notificationId: batchNotifications[0].id,
                  tag: `n-${batchNotifications[0].id}`,
                  deepLink: alarmDeepLink(batchNotifications[0].task_id),
                  // MEETING alarms only: a Huddle record link (recordPath/recordUrl/recordPackage). Empty for
                  // every other type, so their payloads are unchanged (ACT:alarm-record-link).
                  ...meetingRecordPushFields(batchNotifications[0]),
                } : {}),
              }
            }
          });

          if (pushError) {
            console.error(`Push notification failed: ${pushError.message}`);
          }

          // Deadline reminders: the nag's OWN switches pick email/chat (H4, H5); every other type keeps the
          // global channel filter unchanged (AC-R4). Failure KINDS are recorded on the nag row (AC-D7/D8).
          const singleRow = batchNotifications.length === 1 ? batchNotifications[0] : null;
          const isNag = primaryType === DEADLINE_REMINDER_TYPE;
          const nagFailures: string[] = [];
          if (isNag && nagPushFailed(pushError, pushData)) nagFailures.push('push_failed');
          // The owner's phone runs the HUDDLE app, which a journey-native push never reaches: send the same
          // full-screen alarm (with Done) there too. Only for deadline nags; every other type is unchanged.
          if (isNag && singleRow) {
            try {
              const { data: hData, error: hError } = await supabaseClient.functions.invoke('send-push-notification', {
                body: nagHuddleAlarmBody({ userId, title, body, taskId: singleRow.task_id ?? null, notificationId: singleRow.id }),
              });
              if (nagPushFailed(hError, hData)) nagFailures.push('huddle_push_failed');
            } catch {
              nagFailures.push('huddle_push_failed');
            }
          }
          if (isNag && singleRow && wantsChat(primaryType, singleRow.metadata)) {
            try {
              const { error: chatError } = await supabaseClient.functions.invoke('send-chat-message', {
                body: { userId, message: `${title}\n\n${body}`, sendPush: false },
              });
              if (chatError) nagFailures.push('chat_failed');
            } catch {
              nagFailures.push('chat_failed');
            }
          }

          const channelsForDelivery = deliveryChannelsFor(primaryType, enabledChannels, singleRow?.metadata);
          
          if (channelsForDelivery.length > 0) {
            const singleTaskId = batchNotifications.length === 1 ? batchNotifications[0].task_id : null;
            const taskInfo = singleTaskId ? taskDetails[singleTaskId] : null;
            
            const notificationData: Record<string, any> = {
              type: batchNotifications.length === 1 ? batchNotifications[0].notification_type : 'batched_reminders',
              taskId: singleTaskId,
              notificationIds: notificationIds,
              batchSize: batchNotifications.length
            };
            
            if (taskInfo) {
              console.log(`📋 Including task info: start=${taskInfo.start_time}, end=${taskInfo.end_time}`);
              notificationData.startTime = taskInfo.start_time;
              notificationData.endTime = taskInfo.end_time;
              notificationData.estimateMinutes = taskInfo.estimate_minutes;
              notificationData.taskTitle = taskInfo.title;
            }
            
            // TRACE: Pre-handoff to send-unified-notification
            const handoffCorrelation = notificationIds[0] || crypto.randomUUID();
            supabaseClient.from('activity_log').insert({
              user_id: userId,
              activity_type: 'notification_handoff_start',
              session_id: handoffCorrelation,
              status: 'started',
              stage: 'delivery_to_unified',
              metadata: {
                channels: channelsForDelivery,
                notificationIds,
                batchSize: batchNotifications.length,
                title,
                timestamp: new Date().toISOString()
              }
            }).then(() => {}).catch(() => {});

            const { data: unifiedResult, error: unifiedError } = await supabaseClient.functions.invoke('send-unified-notification', {
              body: {
                userId: userId,
                title: title,
                body: body,
                channels: channelsForDelivery,
                data: notificationData,
                notificationId: notificationIds[0]
              }
            });

            // TRACE: Post-handoff result
            supabaseClient.from('activity_log').insert({
              user_id: userId,
              activity_type: 'notification_handoff_end',
              session_id: handoffCorrelation,
              status: unifiedError ? 'error' : 'completed',
              stage: 'delivery_to_unified',
              error_message: unifiedError?.message || null,
              metadata: {
                channels: channelsForDelivery,
                success: !unifiedError,
                resultSummary: unifiedResult ? JSON.stringify(unifiedResult).substring(0, 300) : null,
                timestamp: new Date().toISOString()
              }
            }).then(() => {}).catch(() => {});

            if (unifiedError) {
              console.error(`Unified notification failed: ${unifiedError.message}`);
            }
            if (isNag && nagEmailFailed(unifiedError, unifiedResult)) nagFailures.push('email_failed');
          }

          if (!isNag && pushError && enabledChannels.some((channel: string) => ['SLACK', 'EMAIL', 'OUTLOOK_EVENT', 'GOOGLE_EVENT'].includes(channel))) {
            throw new Error(`All notification delivery methods failed`);
          }

          // A nag never nulls a reason send-unified-notification already stored, and records its own failure
          // kinds in front of it (AC-D7/D8). Every other type keeps the original update exactly.
          let deliveredUpdate: Record<string, unknown> = { delivered_at: new Date().toISOString(), failure_reason: null };
          if (isNag) {
            let existingReason: string | null = null;
            if (nagFailures.length) {
              try {
                const { data: cur } = await supabaseClient
                  .from('scheduled_notifications').select('failure_reason').eq('id', notificationIds[0]).maybeSingle();
                existingReason = cur?.failure_reason ?? null;
              } catch { /* keep the kinds alone */ }
            }
            deliveredUpdate = nagDeliveredUpdate(new Date().toISOString(), nagFailures, existingReason);
          }
          const { error: updateError } = await supabaseClient
            .from('scheduled_notifications')
            .update(deliveredUpdate)
            .in('id', notificationIds);

          if (updateError) {
            console.error('Error updating notification status:', updateError);
            failed += batchNotifications.length;
          } else {
            console.log(`Successfully delivered batch for user ${userId} (${batchNotifications.length} notifications)`);
            delivered += batchNotifications.length;
            
            for (const notif of batchNotifications) {
              supabaseClient.from('activity_log').insert({
                user_id: userId,
                activity_type: 'notification_delivered',
                session_id: notif.id,
                status: 'completed',
                stage: notif.notification_type,
                metadata: { 
                  task_id: notif.task_id,
                  channels: enabledChannels,
                  title: notif.title,
                  notification_type: notif.notification_type
                }
              }).then(() => {
                console.log(`[DELIVERY] Activity logged: notification_delivered for ${notif.notification_type}`);
              }).catch(() => {
                // Silently ignore logging failures
              });
            }
          }

        } catch (error) {
          console.error(`Failed to deliver batch ${batchKey}:`, error);
          
          const notificationIds = batchNotifications.map((n: any) => n.id);
          
          const { error: failError } = await supabaseClient
            .from('scheduled_notifications')
            .update({ 
              failed_at: new Date().toISOString(),
              failure_reason: error instanceof Error ? error.message : String(error) || 'Unknown error'
            })
            .in('id', notificationIds);

          if (failError) {
            console.error('Error updating notification failure status:', failError);
          }
          
          failed += batchNotifications.length;
        }
      }
    }

    console.log(`Notification processing complete: ${delivered} delivered, ${partial} partial, ${failed} failed`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        processed: pendingNotifications.length,
        delivered,
        partial,
        failed,
        message: `Processed ${pendingNotifications.length} notifications: ${delivered} delivered, ${partial} partial, ${failed} failed`
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error: any) {
    console.error('Error in notification delivery function:', error);
    
    return new Response(
      JSON.stringify({ 
        error: 'Internal server error', 
        details: error.message 
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
