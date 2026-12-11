import { useState } from 'react';

const countries = [
  ['EG', 'مصر', '+20'], ['SA', 'السعودية', '+966'], ['AE', 'الإمارات', '+971'], ['JO', 'الأردن', '+962'],
  ['LB', 'لبنان', '+961'], ['KW', 'الكويت', '+965'], ['QA', 'قطر', '+974'], ['BH', 'البحرين', '+973'],
  ['OM', 'عُمان', '+968'], ['GB', 'المملكة المتحدة', '+44'], ['US', 'الولايات المتحدة', '+1'],
  ['CA', 'كندا', '+1'], ['AU', 'أستراليا', '+61'], ['IN', 'الهند', '+91'],
];

const digitsOnly = (value) => String(value || '').replace(/\D/g, '');

export default function PhoneField({ value, onChange, label, required = false }) {
  const normalized = String(value || '');
  const [countryIso, setCountryIso] = useState(() => countries.find(([iso, , code]) => normalized.startsWith(code) && iso !== 'CA')?.[0] || 'EG');
  const selectedCountry = countries.find(([iso]) => iso === countryIso) || countries[0];
  const inferredCountry = [...countries].sort((a, b) => b[2].length - a[2].length)
    .find(([, , code]) => normalized.startsWith(code));
  const country = !normalized || normalized.startsWith(selectedCountry[2])
    ? selectedCountry
    : inferredCountry || countries[0];
  const [, , countryCode] = country;
  const maxLocalDigits = 15 - digitsOnly(countryCode).length;
  let localNumber = normalized.startsWith(countryCode) ? normalized.slice(countryCode.length) : normalized;
  localNumber = digitsOnly(localNumber).replace(/^0+/, '');

  const changeLocalNumber = (raw) => {
    const trimmed = String(raw || '').trim();
    let local = digitsOnly(trimmed);
    const codeDigits = digitsOnly(countryCode);
    if (trimmed.startsWith('+') && local.startsWith(codeDigits)) {
      local = local.slice(codeDigits.length);
    } else if (trimmed.startsWith('00') && local.startsWith(`00${codeDigits}`)) {
      local = local.slice(codeDigits.length + 2);
    }
    local = local.replace(/^0+/, '');
    onChange(local ? `${countryCode}${local}` : '');
  };

  return (
    <fieldset className="block text-sm text-slate-300">
      <legend className="text-sm text-slate-300">{label}</legend>
      <div className="mt-1.5 flex gap-2">
        <select aria-label={`مفتاح الدولة: ${label}`} value={country[0]}
          onChange={(event) => { const nextIso = event.target.value; setCountryIso(nextIso); const nextCode = countries.find(([iso]) => iso === nextIso)?.[2] || '+20'; onChange(localNumber ? `${nextCode}${localNumber}` : ''); }}
          className="min-h-12 max-w-[45%] rounded-xl border border-slate-700 bg-slate-800 p-3 text-white">
          {countries.map(([iso, name, code]) => <option key={iso} value={iso}>{name} {code}</option>)}
        </select>
        <input required={required} type="tel" inputMode="numeric" autoComplete="tel-national" dir="ltr"
          aria-label={label} value={localNumber} onChange={(event) => changeLocalNumber(event.target.value)}
          minLength={7} maxLength={maxLocalDigits} pattern={`[0-9]{7,${maxLocalDigits}}`} title="أدخل رقم الهاتف من دون صفر البداية أو مفتاح الدولة"
          className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-left text-white focus:border-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400" />
      </div>
    </fieldset>
  );
}
