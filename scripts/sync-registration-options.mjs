import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const optionsPath = path.join(root, 'shared', 'registration-options.json');
const dartPath = path.join(root, 'Mobile', 'lib', 'data', 'residence_options.dart');
const options = JSON.parse(fs.readFileSync(optionsPath, 'utf8'));

const dartString = (value) => JSON.stringify(value).replaceAll('$', '\\$');
const normalizeEol = (text) => text.replace(/\r\n/g, '\n');

const dartList = (items, render) => items.map((item) => `  ${render(item)},`).join('\n');
const placesMap = Object.entries(options.egyptPlacesByGovernorate)
  .map(([governorate, places]) => `  ${dartString(governorate)}: [\n${dartList(places, dartString)}\n  ],`)
  .join('\n');
const higherEducationGrades = (options.higherEducationGrades || []).map(dartString).join(', ');
const output = `// Generated from shared/registration-options.json. Do not edit by hand.\n\nconst String egyptCountryCode = ${dartString(options.egyptCountryCode)};\nconst String egyptCountryName = ${dartString(options.egyptCountryName)};\nconst List<String> egyptGovernorates = [\n${dartList(options.egyptGovernorates, dartString)}\n];\nconst Map<String, List<String>> egyptPlacesByGovernorate = {\n${placesMap}\n};\n\nconst Set<String> higherEducationGrades = {${higherEducationGrades}};\nbool isHigherEducationGrade(String grade) => higherEducationGrades.contains(grade);\n`;

if (process.argv.includes('--check')) {
  const current = fs.existsSync(dartPath) ? fs.readFileSync(dartPath, 'utf8') : '';
  if (normalizeEol(current) !== normalizeEol(output)) {
    console.error('Mobile residence options are out of sync with shared/registration-options.json.');
    process.exitCode = 1;
  } else {
    console.log(`Options match: ${options.egyptGovernorates.length} governorates and ${Object.values(options.egyptPlacesByGovernorate).flat().length} places.`);
  }
} else {
  fs.mkdirSync(path.dirname(dartPath), { recursive: true });
  fs.writeFileSync(dartPath, output, 'utf8');
  console.log(`Generated ${path.relative(root, dartPath)} from the shared options.`);
}
