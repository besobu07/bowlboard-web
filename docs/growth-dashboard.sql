-- Admin-only. Daily signals are not total games or scans; distinct browser IDs are not people.
select (select count(*) from auth.users where not is_anonymous) registered_accounts,
 (select count(*) from auth.users where not is_anonymous and created_at>=now()-interval '7 days') registrations_7d,
 (select count(*) from public.bowlboard_sync_v2) synced_accounts,
 count(distinct browser_id) filter(where activity_day=(now() at time zone 'UTC')::date) active_browsers_today,
 count(distinct browser_id) filter(where activity_day>=(now() at time zone 'UTC')::date-6) active_browsers_7d,
 count(distinct browser_id) filter(where activity_day>=(now() at time zone 'UTC')::date-6 and account_mode='guest') guest_browsers_7d,
 count(distinct browser_id) filter(where activity_day>=(now() at time zone 'UTC')::date-6 and event_kind='game_logged') logging_browsers_7d,
 count(distinct browser_id) filter(where activity_day>=(now() at time zone 'UTC')::date-6 and event_kind='scan_attempt') scanning_browsers_7d,
 count(distinct browser_id) filter(where activity_day>=(now() at time zone 'UTC')::date-6 and event_kind='scan_review') review_browsers_7d,
 count(distinct browser_id) filter(where activity_day>=(now() at time zone 'UTC')::date-6 and event_kind='feedback_prepared') feedback_preparing_browsers_7d
from public.bowlboard_usage_daily;
select activity_day,count(distinct browser_id) active_browsers,count(distinct browser_id) filter(where account_mode='guest') guest_browsers,count(distinct browser_id) filter(where event_kind='game_logged') logging_browsers,count(distinct browser_id) filter(where event_kind='scan_attempt') scanning_browsers from public.bowlboard_usage_daily group by activity_day order by activity_day desc;
select campaign,count(distinct browser_id) consenting_browsers from public.bowlboard_usage_daily where activity_day>=(now() at time zone 'UTC')::date-29 group by campaign order by consenting_browsers desc;
