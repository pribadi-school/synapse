-- Weekly targets now start on Friday. Weeks saved under a Monday move to the Friday before, so this week's progress stays.
UPDATE target_progress SET week = DATE_SUB(week, INTERVAL 3 DAY) WHERE WEEKDAY(week) = 0;
UPDATE target_acks SET week = DATE_SUB(week, INTERVAL 3 DAY) WHERE WEEKDAY(week) = 0;
