// Gắn biểu tượng và thông tin phiên bản cho file .exe (không cần Wine)
import * as ResEdit from 'resedit';
import * as PELibrary from 'pe-library';
import fs from 'node:fs';
const [exePath, icoPath] = process.argv.slice(2);
const exe = PELibrary.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true });
const res = PELibrary.NtExecutableResource.from(exe);
const ico = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const gid = groups.length ? groups[0].id : 1; const lang = groups.length ? groups[0].lang : 1033;
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, gid, lang, ico.icons.map(i => i.data));
const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
if (vi) {
  const l = { lang: 1033, codepage: 1200 };
  vi.setStringValues(l, { FileDescription: 'Doi Vien So - Lien doi THCS 1 Da Bac', ProductName: 'Doi Vien So', CompanyName: 'Lien doi Truong THCS 1 Da Bac', LegalCopyright: 'Lien doi Truong THCS 1 Da Bac', OriginalFilename: 'DoiVienSo.exe', InternalName: 'DoiVienSo' });
  vi.removeStringValue(l, 'OriginalFilename'); vi.setStringValues(l, { OriginalFilename: 'DoiVienSo.exe' });
  vi.setFileVersion(1, 0, 0, 0, 1033); vi.setProductVersion(1, 0, 0, 0, 1033);
  vi.outputToResourceEntries(res.entries);
}
res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));
console.log('Đã gắn biểu tượng:', exePath);
