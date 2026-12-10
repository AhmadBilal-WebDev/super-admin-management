/**
 * Calendar day / week / month bounds in a given IANA timezone (default Asia/Karachi).
 */

const DEFAULT_TZ = "Asia/Karachi";

const pad2 = (n) => String(n).padStart(2, "0");

const getTzParts = (date, timeZone) => {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
        weekday: "short",
    }).formatToParts(date);

    const map = {};
    for (const p of parts) {
        if (p.type !== "literal") map[p.type] = p.value;
    }

    return {
        year: Number(map.year),
        month: Number(map.month),
        day: Number(map.day),
        hour: Number(map.hour),
        minute: Number(map.minute),
        second: Number(map.second),
        weekday: map.weekday,
    };
};

/** Approximate instant for local Y-M-D 00:00:00 in timeZone */
const zonedLocalStartToUtc = (year, month, day, timeZone) => {
    let guess = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));

    for (let i = 0; i < 3; i += 1) {
        const p = getTzParts(guess, timeZone);
        const asUtc = Date.UTC(
            p.year,
            p.month - 1,
            p.day,
            p.hour,
            p.minute,
            p.second
        );
        const wanted = Date.UTC(year, month - 1, day, 0, 0, 0);
        guess = new Date(guess.getTime() + (wanted - asUtc));
    }

    return guess;
};

const addCalendarDays = (year, month, day, delta) => {
    const dt = new Date(Date.UTC(year, month - 1, day + delta));
    return {
        year: dt.getUTCFullYear(),
        month: dt.getUTCMonth() + 1,
        day: dt.getUTCDate(),
    };
};

const weekdayIndex = (weekday) => {
    const map = {
        Sun: 0,
        Mon: 1,
        Tue: 2,
        Wed: 3,
        Thu: 4,
        Fri: 5,
        Sat: 6,
    };
    return map[weekday] ?? 0;
};

const buildOverviewDateRanges = (now = new Date(), timeZone = DEFAULT_TZ) => {
    const tz = String(timeZone || DEFAULT_TZ).trim() || DEFAULT_TZ;
    const p = getTzParts(now, tz);

    const todayStart = zonedLocalStartToUtc(p.year, p.month, p.day, tz);
    const tomorrow = addCalendarDays(p.year, p.month, p.day, 1);
    const todayEnd = zonedLocalStartToUtc(
        tomorrow.year,
        tomorrow.month,
        tomorrow.day,
        tz
    );

    // Week starts Monday
    const dow = weekdayIndex(p.weekday);
    const daysFromMonday = dow === 0 ? 6 : dow - 1;
    const monday = addCalendarDays(p.year, p.month, p.day, -daysFromMonday);
    const weekStart = zonedLocalStartToUtc(
        monday.year,
        monday.month,
        monday.day,
        tz
    );
    const nextMonday = addCalendarDays(monday.year, monday.month, monday.day, 7);
    const weekEnd = zonedLocalStartToUtc(
        nextMonday.year,
        nextMonday.month,
        nextMonday.day,
        tz
    );

    const monthStart = zonedLocalStartToUtc(p.year, p.month, 1, tz);
    const nextMonth =
        p.month === 12
            ? { year: p.year + 1, month: 1, day: 1 }
            : { year: p.year, month: p.month + 1, day: 1 };
    const monthEnd = zonedLocalStartToUtc(
        nextMonth.year,
        nextMonth.month,
        nextMonth.day,
        tz
    );

    const fmt = (d) => d.toISOString();

    return {
        timeZone: tz,
        now: fmt(now),
        today: {
            key: "today",
            label: `${p.year}-${pad2(p.month)}-${pad2(p.day)}`,
            from: todayStart,
            to: todayEnd,
            fromIso: fmt(todayStart),
            toIso: fmt(todayEnd),
        },
        week: {
            key: "week",
            label: "this_week",
            from: weekStart,
            to: weekEnd,
            fromIso: fmt(weekStart),
            toIso: fmt(weekEnd),
        },
        month: {
            key: "month",
            label: `${p.year}-${pad2(p.month)}`,
            from: monthStart,
            to: monthEnd,
            fromIso: fmt(monthStart),
            toIso: fmt(monthEnd),
        },
    };
};

export { DEFAULT_TZ, buildOverviewDateRanges };
export default buildOverviewDateRanges;
