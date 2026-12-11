function getCairoTodayIso(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

export function isValidGovernorateCode(code) {
  if (!/^\d{2}$/.test(code)) return false;
  const numeric = Number(code);
  return (numeric >= 1 && numeric <= 35) || numeric === 88;
}

export function getBirthDateFromNationalId(nationalId, now = new Date()) {
  const value = String(nationalId || '').trim();
  if (!/^[23]\d{13}$/.test(value)) return '';

  const governorateCode = value.slice(7, 9);
  if (!isValidGovernorateCode(governorateCode)) return '';

  const century = value[0] === '2' ? 1900 : 2000;
  const year = century + Number(value.slice(1, 3));
  const month = Number(value.slice(3, 5));
  const day = Number(value.slice(5, 7));
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    return '';
  }

  const birthDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (birthDate > getCairoTodayIso(now)) {
    return '';
  }

  return birthDate;
}

export function isValidEgyptianNationalId(nationalId, now = new Date()) {
  return Boolean(getBirthDateFromNationalId(nationalId, now));
}

export function maskNationalId(nationalId) {
  const digits = String(nationalId || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return digits;
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}
