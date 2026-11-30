const IST_OFFSET_MS = 330 * 60 * 1000; // Asia/Kolkata is fixed UTC+05:30

export function parseIstDateToUtcRange(dateStr: string): {
  dayOfWeek: number;
  dayStartUtc: Date;
  dayEndUtc: Date;
  year: number;
  month: number;
  day: number;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error('Invalid date format. Expected YYYY-MM-DD.');
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new Error('Invalid calendar date.');
  }

  const dayStartUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - IST_OFFSET_MS;
  const dayEndUtcMs = dayStartUtcMs + 24 * 60 * 60 * 1000;

  return {
    dayOfWeek: probe.getUTCDay(),
    dayStartUtc: new Date(dayStartUtcMs),
    dayEndUtc: new Date(dayEndUtcMs),
    year,
    month,
    day,
  };
}

export function timeStringToMinutes(timeStr: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeStr);
  if (!match) {
    throw new Error('Invalid time format. Expected HH:MM.');
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function getIstDateAndMinutes(utcDate: Date): {
  dateStr: string;
  dayOfWeek: number;
  minutesSinceMidnight: number;
} {
  const istMs = utcDate.getTime() + IST_OFFSET_MS;
  const ist = new Date(istMs);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');

  return {
    dateStr: `${year}-${month}-${day}`,
    dayOfWeek: ist.getUTCDay(),
    minutesSinceMidnight: ist.getUTCHours() * 60 + ist.getUTCMinutes(),
  };
}

export function getTodayIstDateString(now: Date = new Date()): string {
  return getIstDateAndMinutes(now).dateStr;
}
