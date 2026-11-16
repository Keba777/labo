/* eslint-disable no-console */
/**
 * Realistic demo data. Idempotent: drops the database and rebuilds it.
 *   npm run seed            (dev, against MONGO_URL)
 *   docker compose exec api node dist/seed.js
 * Every account's password is: labo1234
 */
import mongoose, { Types } from 'mongoose';
import { connectDb } from './lib/db';
import { hashPassword } from './modules/auth.routes';
import {
  AuditLog,
  Booking,
  Certification,
  Counter,
  CustodyEvent,
  Equipment,
  Incident,
  InventoryItem,
  InventoryLot,
  Lab,
  Location,
  MaintenanceTicket,
  Notification,
  Project,
  ProjectNote,
  Sample,
  StockMovement,
  User,
} from './models';
import { GENESIS, hashEntry } from './lib/hashchain';
import { Role } from './lib/permissions';

/* deterministic PRNG so every seed looks the same */
let s = 20261116;
const rnd = () => {
  s |= 0;
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const DAY = 86_400_000;
const now = new Date();
const daysFrom = (d: number) => new Date(now.getTime() + d * DAY);
/** A local (UTC+3) wall-clock time on a day offset, returned as a UTC Date. */
const at = (dayOffset: number, hour: number, minute = 0) => {
  const d = new Date(now.getTime() + dayOffset * DAY);
  const local = new Date(d.getTime() + 3 * 3600_000);
  local.setUTCHours(hour, minute, 0, 0);
  return new Date(local.getTime() - 3 * 3600_000);
};
const isWeekend = (dayOffset: number) => {
  const local = new Date(now.getTime() + dayOffset * DAY + 3 * 3600_000);
  return [0, 6].includes(local.getUTCDay());
};

interface AuditEvt {
  at: Date;
  actor?: Types.ObjectId;
  actorName: string;
  action: string;
  entity: string;
  entityId?: unknown;
  lab?: Types.ObjectId;
  summary: string;
}
const auditEvents: AuditEvt[] = [];
const log = (e: AuditEvt) => auditEvents.push(e);

async function main() {
  await connectDb();
  console.log('› dropping database');
  await mongoose.connection.dropDatabase();
  await mongoose.connection.syncIndexes();

  const pw = await hashPassword('labo1234');

  /* ───────────── Labs ───────────── */
  const mbl = await Lab.create({
    name: 'Molecular Biology Lab',
    code: 'MBL',
    department: 'Department of Microbial, Cellular & Molecular Biology',
    description: 'Shared molecular and cell-culture facility for postgraduate research and undergraduate practicals.',
    coverImage: '/images/bench.jpg',
  });
  const acl = await Lab.create({
    name: 'Analytical Chemistry Lab',
    code: 'ACL',
    department: 'Department of Chemistry',
    description: 'Chromatography, spectroscopy and wet-chemistry instruments for environmental and food analysis.',
    coverImage: '/images/tubes.jpg',
  });

  /* ───────────── People ───────────── */
  type P = { name: string; email: string; title: string; roles: [Types.ObjectId, Role][]; superAdmin?: boolean; reliability?: number };
  const people: P[] = [
    { name: 'Hanna Bekele', email: 'hanna@labo.dev', title: 'Head of Research Facilities', roles: [[mbl._id, 'admin'], [acl._id, 'admin']], superAdmin: true },
    { name: 'Yonas Girma', email: 'yonas@labo.dev', title: 'Lab Manager, Molecular Biology', roles: [[mbl._id, 'manager'], [acl._id, 'researcher']] },
    { name: 'Meron Alemu', email: 'meron@labo.dev', title: 'Senior Lab Technician', roles: [[mbl._id, 'technician']] },
    { name: 'Dawit Haile', email: 'dawit@labo.dev', title: 'PhD candidate, Plant Genomics', roles: [[mbl._id, 'researcher']] },
    { name: 'Bethlehem Getachew', email: 'bethlehem@labo.dev', title: 'Postdoctoral Researcher, Microbiology', roles: [[mbl._id, 'researcher']] },
    { name: 'Liya Tadesse', email: 'liya@labo.dev', title: 'MSc student, Biotechnology', roles: [[mbl._id, 'student']] },
    { name: 'Samuel Kebede', email: 'samuel@labo.dev', title: 'BSc final-year student', roles: [[mbl._id, 'student']], reliability: 70 },
    { name: 'Tigist Worku', email: 'tigist@labo.dev', title: 'Lab Manager, Analytical Chemistry', roles: [[acl._id, 'manager']] },
    { name: 'Abel Mengistu', email: 'abel@labo.dev', title: 'Instrument Technician', roles: [[acl._id, 'technician']] },
    { name: 'Natnael Fikru', email: 'natnael@labo.dev', title: 'MSc student, Environmental Chemistry', roles: [[acl._id, 'student']], reliability: 90 },
    { name: 'Rahel Assefa', email: 'rahel@labo.dev', title: 'Quality Assurance Officer', roles: [[mbl._id, 'auditor'], [acl._id, 'auditor']] },
  ];
  const U: Record<string, Types.ObjectId> = {};
  const N: Record<string, string> = {};
  for (const p of people) {
    const u = await User.create({
      name: p.name,
      email: p.email,
      title: p.title,
      passwordHash: pw,
      isSuperAdmin: !!p.superAdmin,
      memberships: p.roles.map(([lab, role]) => ({ lab, role })),
      reliability: p.reliability ?? 100,
      lastLoginAt: daysFrom(-rnd() * 3),
      createdAt: daysFrom(-120),
    });
    const key = p.email.split('@')[0];
    U[key] = u._id;
    N[key] = p.name;
  }
  log({ at: daysFrom(-120), actor: U.hanna, actorName: N.hanna, action: 'lab.create', entity: 'Lab', entityId: mbl._id, lab: mbl._id, summary: 'Created Molecular Biology Lab' });
  log({ at: daysFrom(-120), actor: U.hanna, actorName: N.hanna, action: 'lab.create', entity: 'Lab', entityId: acl._id, lab: acl._id, summary: 'Created Analytical Chemistry Lab' });

  /* ───────────── Locations ───────────── */
  const loc = async (lab: Types.ObjectId, parent: { _id: Types.ObjectId; path: string } | null, type: string, name: string, extra: Record<string, unknown> = {}) =>
    Location.create({ lab, parent: parent?._id ?? null, type, name, path: parent ? `${parent.path} / ${name}` : name, ...extra });

  const r204 = await loc(mbl._id, null, 'room', 'Room 204 · Molecular bench', { safetyLevel: 'BSL-1', ppe: ['Lab coat', 'Nitrile gloves'] });
  const r206 = await loc(mbl._id, null, 'room', 'Room 206 · Tissue culture', { safetyLevel: 'BSL-2', ppe: ['Lab coat', 'Nitrile gloves', 'Eye protection'] });
  const r208 = await loc(mbl._id, null, 'room', 'Room 208 · Imaging', { safetyLevel: 'BSL-1', ppe: ['Lab coat'] });
  const r210 = await loc(mbl._id, null, 'room', 'Room 210 · Cold storage', { safetyLevel: 'BSL-1', ppe: ['Lab coat', 'Cryo gloves'] });
  const freezer = await loc(mbl._id, r210, 'storage', '−80 °C Freezer A', { conditions: { tempC: -80, kind: 'Ultra-low freezer' } });
  const rack1 = await loc(mbl._id, freezer, 'rack', 'Rack 1');
  const rack2 = await loc(mbl._id, freezer, 'rack', 'Rack 2');
  const boxDNA = await loc(mbl._id, rack1, 'box', 'Box 01 · Genomic DNA', { grid: { rows: 9, cols: 9 } });
  const boxRNA = await loc(mbl._id, rack1, 'box', 'Box 02 · RNA extracts', { grid: { rows: 9, cols: 9 } });
  const boxSerum = await loc(mbl._id, rack2, 'box', 'Box 03 · Serum & plasma', { grid: { rows: 9, cols: 9 } });
  const boxIso = await loc(mbl._id, rack2, 'box', 'Box 04 · Bacterial isolates', { grid: { rows: 9, cols: 9 } });
  const fridge = await loc(mbl._id, r204, 'storage', '4 °C Reagent fridge', { conditions: { tempC: 4, kind: 'Refrigerator' } });
  const minus20 = await loc(mbl._id, r204, 'storage', '−20 °C Enzyme freezer', { conditions: { tempC: -20, kind: 'Freezer' } });
  const flamCab = await loc(mbl._id, r204, 'storage', 'Flammables cabinet F1', { conditions: { kind: 'Ventilated safety cabinet' } });
  const acidCab = await loc(mbl._id, r204, 'storage', 'Acid cabinet A1', { conditions: { kind: 'Corrosives cabinet' } });
  const baseShelf = await loc(mbl._id, r204, 'storage', 'Base shelf B1', { conditions: { kind: 'Open shelf' } });
  const dryShelf = await loc(mbl._id, r204, 'storage', 'Dry goods shelf', { conditions: { kind: 'Open shelf' } });

  const r105 = await loc(acl._id, null, 'room', 'Room 105 · Instrument hall', { safetyLevel: 'BSL-1', ppe: ['Lab coat', 'Safety glasses'] });
  const r107 = await loc(acl._id, null, 'room', 'Room 107 · Wet chemistry', { safetyLevel: 'BSL-1', ppe: ['Lab coat', 'Safety glasses', 'Nitrile gloves'] });
  const aclFlam = await loc(acl._id, r107, 'storage', 'Solvent cabinet S1', { conditions: { kind: 'Ventilated safety cabinet' } });
  const aclAcid = await loc(acl._id, r107, 'storage', 'Acid cabinet A2', { conditions: { kind: 'Corrosives cabinet' } });
  const aclOx = await loc(acl._id, r107, 'storage', 'Oxidizer cabinet O1', { conditions: { kind: 'Segregated cabinet' } });
  const aclShelf = await loc(acl._id, r107, 'storage', 'Standards shelf', { conditions: { kind: 'Open shelf' } });

  /* ───────────── Equipment ───────────── */
  let eqSeq = 0;
  const eq = async (lab: Types.ObjectId, location: Types.ObjectId, d: Record<string, unknown>) =>
    Equipment.create({ lab, location, assetTag: `LB-EQ-${String(++eqSeq).padStart(4, '0')}`, purchasedAt: daysFrom(-int(300, 2000)), ...d });

  const gated = (approval = false, cost = 0, max = 240) => ({ requiresCertification: true, requiresApproval: approval, costPerHour: cost, maxMinutes: max, minMinutes: 30, bufferMinutes: 15, maxDaysAhead: 30 });
  const open = (cost = 0, max = 180) => ({ requiresCertification: false, requiresApproval: false, costPerHour: cost, maxMinutes: max, minMinutes: 15, bufferMinutes: 5, maxDaysAhead: 21 });

  const E = {
    ti2: await eq(mbl._id, r208._id, { name: 'Nikon Eclipse Ti2-E', model: 'Ti2-E inverted', manufacturer: 'Nikon', category: 'Imaging', serialNo: 'NK-552190', description: 'Inverted fluorescence microscope with perfect-focus system and live-cell incubation chamber.', bookingRules: gated(true, 15, 240), training: { sopTitle: 'SOP-IMG-02 Fluorescence microscopy & laser safety', validityDays: 365 }, calibration: { intervalDays: 365, lastAt: daysFrom(-200), nextDueAt: daysFrom(165) } }),
    cfx: await eq(mbl._id, r204._id, { name: 'Bio-Rad CFX96 Touch', model: 'CFX96 Touch Real-Time PCR', manufacturer: 'Bio-Rad', category: 'Molecular', serialNo: 'BR-785BR11902', description: 'Real-time PCR detection system, 96-well, 6 channels.', bookingRules: gated(false, 20, 180), training: { sopTitle: 'SOP-MOL-05 qPCR setup and plate loading', validityDays: 365 }, calibration: { intervalDays: 365, lastAt: daysFrom(-90), nextDueAt: daysFrom(275) } }),
    t100: await eq(mbl._id, r204._id, { name: 'Bio-Rad T100 Thermal Cycler', model: 'T100', manufacturer: 'Bio-Rad', category: 'Molecular', serialNo: 'BR-621BR40118', bookingRules: open(5, 240) }),
    cent: await eq(mbl._id, r204._id, { name: 'Eppendorf Centrifuge 5424 R', model: '5424 R refrigerated', manufacturer: 'Eppendorf', category: 'Sample prep', serialNo: '5404AB019233', bookingRules: open(0, 120) }),
    nano: await eq(mbl._id, r204._id, { name: 'Thermo NanoDrop One', model: 'NanoDrop One UV-Vis', manufacturer: 'Thermo Fisher Scientific', category: 'Spectroscopy', serialNo: 'AZY1812345', bookingRules: open(0, 60) }),
    bsc: await eq(mbl._id, r206._id, { name: 'Labconco Logic+ Class II BSC', model: 'Purifier Logic+ A2', manufacturer: 'Labconco', category: 'Containment', serialNo: 'LC-302411050', description: 'Class II Type A2 biosafety cabinet for BSL-2 work.', bookingRules: gated(false, 0, 180), training: { sopTitle: 'SOP-BIO-01 BSL-2 practices & cabinet use', validityDays: 365 }, calibration: { intervalDays: 365, lastAt: daysFrom(-350), nextDueAt: daysFrom(15) } }),
    inc: await eq(mbl._id, r206._id, { name: 'Thermo Heracell VIOS 160i', model: 'CO₂ incubator, 165 L', manufacturer: 'Thermo Fisher Scientific', category: 'Cell culture', serialNo: 'HV-42157830', bookingRules: { ...gated(false, 2, 7 * 24 * 60), minMinutes: 60, bufferMinutes: 0 }, training: { sopTitle: 'SOP-CC-03 Aseptic technique & incubator hygiene', validityDays: 365 } }),
    chemi: await eq(mbl._id, r208._id, { name: 'Bio-Rad ChemiDoc MP', model: 'ChemiDoc MP Imaging System', manufacturer: 'Bio-Rad', category: 'Imaging', serialNo: 'BR-731BR03344', bookingRules: gated(true, 10, 120), training: { sopTitle: 'SOP-IMG-04 Gel & blot imaging', validityDays: 365 } }),
    ultra: await eq(mbl._id, r204._id, { name: 'Beckman Optima XPN-100', model: 'XPN-100 Ultracentrifuge', manufacturer: 'Beckman Coulter', category: 'Sample prep', serialNo: 'CX19044', status: 'maintenance', description: 'Floor-standing ultracentrifuge up to 100,000 rpm. Rotor log must be filled after every run.', bookingRules: gated(true, 25, 480), training: { sopTitle: 'SOP-SP-07 Ultracentrifuge rotor handling', validityDays: 180 }, calibration: { intervalDays: 365, lastAt: daysFrom(-150), nextDueAt: daysFrom(215) } }),
    bal: await eq(mbl._id, r204._id, { name: 'Mettler Toledo XPR205', model: 'XPR205 analytical balance', manufacturer: 'Mettler Toledo', category: 'Weighing', serialNo: 'B947123456', bookingRules: open(0, 60), calibration: { intervalDays: 180, lastAt: daysFrom(-172), nextDueAt: daysFrom(8) } }),
    hplc: await eq(acl._id, r105._id, { name: 'Agilent 1260 Infinity II HPLC', model: '1260 Infinity II, DAD', manufacturer: 'Agilent', category: 'Chromatography', serialNo: 'DEAEZ01234', description: 'Quaternary pump, autosampler, diode-array detector. C18 column installed (Zorbax Eclipse Plus, 4.6×150 mm).', bookingRules: gated(true, 30, 720), training: { sopTitle: 'SOP-CHR-01 HPLC operation & solvent handling', validityDays: 365 }, calibration: { intervalDays: 365, lastAt: daysFrom(-60), nextDueAt: daysFrom(305) } }),
    gcms: await eq(acl._id, r105._id, { name: 'Agilent 7890B GC / 5977B MSD', model: 'GC-MS', manufacturer: 'Agilent', category: 'Chromatography', serialNo: 'US17103022', bookingRules: gated(true, 45, 720), training: { sopTitle: 'SOP-CHR-03 GC-MS tuning and acquisition', validityDays: 365 }, calibration: { intervalDays: 180, lastAt: daysFrom(-100), nextDueAt: daysFrom(80) } }),
    uv: await eq(acl._id, r105._id, { name: 'Shimadzu UV-1900i', model: 'UV-Vis spectrophotometer', manufacturer: 'Shimadzu', category: 'Spectroscopy', serialNo: 'A12345678901', bookingRules: open(5, 120), calibration: { intervalDays: 365, lastAt: daysFrom(-30), nextDueAt: daysFrom(335) } }),
    ftir: await eq(acl._id, r105._id, { name: 'PerkinElmer Spectrum Two', model: 'FT-IR with UATR', manufacturer: 'PerkinElmer', category: 'Spectroscopy', serialNo: '104567', bookingRules: gated(false, 10, 120), training: { sopTitle: 'SOP-SPC-02 FT-IR ATR measurements', validityDays: 365 } }),
    aas: await eq(acl._id, r105._id, { name: 'Thermo iCE 3500 AAS', model: 'Atomic absorption spectrometer', manufacturer: 'Thermo Fisher Scientific', category: 'Spectroscopy', serialNo: 'ICE35-0912', bookingRules: gated(true, 25, 360), training: { sopTitle: 'SOP-SPC-05 Flame AAS & gas safety', validityDays: 365 } }),
    titr: await eq(acl._id, r107._id, { name: 'Metrohm 905 Titrando', model: 'Potentiometric titrator', manufacturer: 'Metrohm', category: 'Wet chemistry', serialNo: '1905001234', bookingRules: open(0, 180) }),
    ph: await eq(acl._id, r107._id, { name: 'Mettler SevenExcellence pH', model: 'S470 pH/conductivity', manufacturer: 'Mettler Toledo', category: 'Wet chemistry', serialNo: 'B712345678', bookingRules: open(0, 60), calibration: { intervalDays: 30, lastAt: daysFrom(-33), nextDueAt: daysFrom(-3) } }),
  };
  const mblEq = [E.ti2, E.cfx, E.t100, E.cent, E.nano, E.bsc, E.inc, E.chemi, E.ultra, E.bal];
  const aclEq = [E.hplc, E.gcms, E.uv, E.ftir, E.aas, E.titr, E.ph];
  for (const e of [...mblEq, ...aclEq]) {
    log({ at: new Date(e.purchasedAt!.getTime() > daysFrom(-110).getTime() ? e.purchasedAt!.getTime() : daysFrom(-110).getTime() + rnd() * DAY * 5), actor: String(e.lab) === String(mbl._id) ? U.meron : U.abel, actorName: String(e.lab) === String(mbl._id) ? N.meron : N.abel, action: 'equipment.create', entity: 'Equipment', entityId: e._id, lab: e.lab as Types.ObjectId, summary: `Added ${e.name} (${e.assetTag})` });
  }
  await Counter.create({ _id: 'equipment', seq: eqSeq });

  /* ───────────── Certifications ───────────── */
  const certify = async (lab: Types.ObjectId, user: string, e: { _id: Types.ObjectId; name: string; training?: { validityDays?: number | null } | null }, by: string, ageDays: number) => {
    const validity = e.training?.validityDays ?? 365;
    const certifiedAt = daysFrom(-ageDays);
    await Certification.create({ lab, user: U[user], equipment: e._id, certifiedBy: U[by], certifiedAt, expiresAt: new Date(certifiedAt.getTime() + validity * DAY) });
    log({ at: certifiedAt, actor: U[by], actorName: N[by], action: 'certification.grant', entity: 'Certification', lab, summary: `Certified ${N[user]} on ${e.name} for ${validity} days` });
  };
  for (const e of [E.ti2, E.cfx, E.bsc, E.inc, E.chemi, E.ultra]) {
    await certify(mbl._id, 'yonas', e, 'hanna', 100);
    await certify(mbl._id, 'meron', e, 'yonas', 95);
  }
  for (const e of [E.cfx, E.bsc, E.chemi, E.ti2]) await certify(mbl._id, 'dawit', e, 'yonas', int(40, 90));
  for (const e of [E.bsc, E.inc, E.cfx]) await certify(mbl._id, 'bethlehem', e, 'yonas', int(30, 80));
  await certify(mbl._id, 'bethlehem', E.ultra, 'meron', 165); // 180-day validity → expires in ~15 days
  await certify(mbl._id, 'liya', E.cfx, 'meron', 50);
  await certify(mbl._id, 'liya', E.bsc, 'meron', 352); // expiring soon
  await certify(mbl._id, 'samuel', E.bsc, 'meron', 400); // expired
  for (const e of [E.hplc, E.gcms, E.ftir, E.aas]) {
    await certify(acl._id, 'tigist', e, 'hanna', 110);
    await certify(acl._id, 'abel', e, 'tigist', 105);
  }
  await certify(acl._id, 'yonas', E.hplc, 'tigist', 70);
  await certify(acl._id, 'natnael', E.aas, 'abel', 45);
  await certify(acl._id, 'natnael', E.ftir, 'abel', 60);

  /* ───────────── Projects ───────────── */
  const proj = async (lab: Types.ObjectId, code: string, d: Record<string, unknown>) => {
    const p = await Project.create({ lab, code, ...d });
    const startAt = (d.startDate as Date) ?? daysFrom(-90);
    log({ at: startAt > now ? daysFrom(-1.5) : startAt, actor: d.lead as Types.ObjectId, actorName: Object.keys(U).map((k) => (String(U[k]) === String(d.lead) ? N[k] : '')).join(''), action: 'project.create', entity: 'Project', entityId: p._id, lab, summary: `Created ${code} ${d.name}` });
    return p;
  };
  const P = {
    teff: await proj(mbl._id, 'PRJ-001', { name: 'Drought-tolerance markers in teff (Eragrostis tef)', summary: 'Genotyping 96 teff accessions for drought-responsive SNPs; qPCR validation of DREB-family expression under water stress.', lead: U.yonas, members: [U.yonas, U.dawit, U.liya], startDate: daysFrom(-180), endDate: daysFrom(370), budget: 420000, funding: 'Ethiopian Institute of Agricultural Research — collaborative grant' }),
    amr: await proj(mbl._id, 'PRJ-002', { name: 'Antimicrobial resistance in urban wastewater isolates', summary: 'Isolation of E. coli and Klebsiella from four treatment sites; ESBL screening and resistance-gene PCR panel.', lead: U.bethlehem, members: [U.bethlehem, U.samuel, U.meron], startDate: daysFrom(-120), endDate: daysFrom(240), budget: 285000, funding: 'University research grant (VPRTT)' }),
    cell: await proj(mbl._id, 'PRJ-003', { name: 'Cell-line authentication & mycoplasma screening', summary: 'Quarterly STR profiling and PCR-based mycoplasma testing of all lines held in the facility.', lead: U.meron, members: [U.meron, U.yonas], status: 'active', startDate: daysFrom(-300), budget: 60000, funding: 'Facility core budget' }),
    awash: await proj(acl._id, 'PRJ-004', { name: 'Heavy-metal profiling of Awash River sediments', summary: 'Pb, Cd, Cr and Hg in sediment cores from 12 sampling points; acid digestion followed by AAS.', lead: U.tigist, members: [U.tigist, U.natnael, U.abel], startDate: daysFrom(-150), endDate: daysFrom(200), budget: 350000, funding: 'Environmental Protection Authority' }),
    coffee: await proj(acl._id, 'PRJ-005', { name: 'Caffeine & chlorogenic acids in Ethiopian coffee varietals', summary: 'HPLC-DAD quantification across Yirgacheffe, Sidama, Guji and Harar green-bean samples.', lead: U.yonas, members: [U.yonas, U.tigist], status: 'planning', startDate: daysFrom(14), endDate: daysFrom(300), budget: 120000, funding: 'Industry partnership' }),
  };
  await Counter.create({ _id: 'project', seq: 5 });

  await ProjectNote.create([
    { project: P.teff._id, author: U.dawit, title: 'qPCR plate 7 — DREB2A, 48 accessions', body: 'Ran 48 accessions in triplicate with EF1α as reference. Two wells (B7, F3) show late amplification — likely pipetting; re-run scheduled.\n\nMelt curves single peak for all primer pairs. Efficiency 96–101 %.', createdAt: daysFrom(-6) },
    { project: P.teff._id, author: U.liya, title: 'DNA extraction batch 4 (CTAB)', body: '24 leaf samples, yields 40–180 ng/µL. A260/280 between 1.78 and 1.92. Stored in Box 01 positions D1–F6.', createdAt: daysFrom(-13) },
    { project: P.amr._id, author: U.bethlehem, title: 'Site C isolates — ESBL screen', body: '17 of 31 E. coli isolates positive on double-disc synergy test. Proceeding to blaCTX-M PCR next week.', createdAt: daysFrom(-4) },
    { project: P.awash._id, author: U.natnael, title: 'Digestion of cores 1–6', body: 'Microwave-assisted HNO₃/H₂O₂ digestion. Fume-hood alarm triggered once during run 3 (see INC-0003). Blanks and CRM within ±8 %.', createdAt: daysFrom(-9) },
  ]);

  /* ───────────── Inventory ───────────── */
  let inSeq = 0;
  const projByLab = { [String(mbl._id)]: [P.teff, P.amr, P.cell], [String(acl._id)]: [P.awash] };
  const usersByLab = { [String(mbl._id)]: ['meron', 'dawit', 'bethlehem', 'liya', 'samuel', 'yonas'], [String(acl._id)]: ['abel', 'natnael', 'tigist'] };

  const item = async (lab: Types.ObjectId, d: Record<string, unknown>, lots: { loc: Types.ObjectId; qty: number; expDays?: number; ageDays: number; used?: number }[]) => {
    const it = await InventoryItem.create({ lab, sku: `LB-IN-${String(++inSeq).padStart(4, '0')}`, ...d });
    let total = 0;
    for (const [i, l] of lots.entries()) {
      const receivedAt = daysFrom(-l.ageDays);
      const lot = await InventoryLot.create({
        lab,
        item: it._id,
        lotNumber: `${String(d.supplier ?? 'X').slice(0, 2).toUpperCase()}${int(10000, 99999)}${String.fromCharCode(65 + i)}`,
        quantity: l.qty,
        initialQuantity: l.qty,
        location: l.loc,
        receivedAt,
        expiresAt: l.expDays !== undefined ? daysFrom(l.expDays) : undefined,
      });
      let bal = l.qty;
      await StockMovement.create({ lab, item: it._id, lot: lot._id, type: 'receive', quantity: l.qty, balanceAfter: bal, user: String(lab) === String(mbl._id) ? U.meron : U.abel, note: 'Goods received', createdAt: receivedAt });
      log({ at: receivedAt, actor: String(lab) === String(mbl._id) ? U.meron : U.abel, actorName: String(lab) === String(mbl._id) ? N.meron : N.abel, action: 'inventory.receive', entity: 'InventoryItem', entityId: it._id, lab, summary: `Received ${l.qty} ${d.unit} of ${d.name}` });
      // consumption history
      const used = l.used ?? 0;
      if (used > 0) {
        const steps = int(3, 9);
        let left = used;
        for (let k = 0; k < steps && left > 0; k++) {
          const q = k === steps - 1 ? left : Math.max(1, Math.round((used / steps) * (0.6 + rnd() * 0.8) * 10) / 10);
          const take = Math.min(q, left, bal);
          if (take <= 0) break;
          left -= take;
          bal = Math.round((bal - take) * 1000) / 1000;
          const who = pick(usersByLab[String(lab)]);
          await StockMovement.create({ lab, item: it._id, lot: lot._id, type: 'consume', quantity: -take, balanceAfter: bal, user: U[who], project: rnd() < 0.75 ? pick(projByLab[String(lab)])._id : undefined, note: '', createdAt: new Date(receivedAt.getTime() + ((k + 1) / (steps + 1)) * (now.getTime() - receivedAt.getTime())) });
        }
        await InventoryLot.updateOne({ _id: lot._id }, { $set: { quantity: bal, openedAt: new Date(receivedAt.getTime() + DAY), ...(bal <= 0 ? { status: 'empty' } : {}) } });
      }
      total += Math.max(bal, 0);
    }
    await InventoryItem.updateOne({ _id: it._id }, { $set: { quantity: Math.round(total * 1000) / 1000 } });
    return it;
  };

  // Molecular Biology Lab
  await item(mbl._id, { name: 'Ethanol, absolute (≥99.8 %)', category: 'chemical', casNumber: '64-17-5', catalogNo: '32221-2.5L', supplier: 'Sigma-Aldrich', unit: 'L', unitCost: 1150, hazards: ['GHS02', 'GHS07'], storageClass: 'flammable', reorderLevel: 5 }, [{ loc: flamCab._id, qty: 10, expDays: 600, ageDays: 80, used: 6.5 }, { loc: flamCab._id, qty: 5, expDays: 700, ageDays: 20 }]);
  await item(mbl._id, { name: 'Isopropanol (2-propanol)', category: 'chemical', casNumber: '67-63-0', catalogNo: 'I9516-1L', supplier: 'Sigma-Aldrich', unit: 'L', unitCost: 980, hazards: ['GHS02', 'GHS07'], storageClass: 'flammable', reorderLevel: 2 }, [{ loc: flamCab._id, qty: 4, expDays: 500, ageDays: 70, used: 2.4 }]);
  await item(mbl._id, { name: 'Chloroform, molecular biology grade', category: 'chemical', casNumber: '67-66-3', catalogNo: 'C2432-500ML', supplier: 'Sigma-Aldrich', unit: 'mL', unitCost: 3.4, hazards: ['GHS06', 'GHS08'], storageClass: 'toxic', storageNote: 'Store in fume hood cabinet. Never mix with acetone or bases.', reorderLevel: 250 }, [{ loc: flamCab._id, qty: 1000, expDays: 300, ageDays: 90, used: 640 }]);
  await item(mbl._id, { name: 'Hydrogen peroxide 30 %', category: 'chemical', casNumber: '7722-84-1', catalogNo: 'H1009-500ML', supplier: 'Sigma-Aldrich', unit: 'mL', unitCost: 1.9, hazards: ['GHS05', 'GHS07'], storageClass: 'oxidizer', storageNote: 'Keep away from organics and metals.', reorderLevel: 100 }, [{ loc: flamCab._id, qty: 500, expDays: 120, ageDays: 40, used: 120 }]);
  await item(mbl._id, { name: 'Hydrochloric acid 37 %', category: 'chemical', casNumber: '7647-01-0', catalogNo: '320331-2.5L', supplier: 'Sigma-Aldrich', unit: 'mL', unitCost: 0.9, hazards: ['GHS05', 'GHS07'], storageClass: 'corrosive-acid', reorderLevel: 500 }, [{ loc: acidCab._id, qty: 2500, expDays: 900, ageDays: 110, used: 380 }]);
  await item(mbl._id, { name: 'Sodium hydroxide pellets', category: 'chemical', casNumber: '1310-73-2', catalogNo: 'S8045-500G', supplier: 'Sigma-Aldrich', unit: 'g', unitCost: 1.2, hazards: ['GHS05'], storageClass: 'corrosive-base', reorderLevel: 100 }, [{ loc: baseShelf._id, qty: 500, expDays: 1200, ageDays: 110, used: 160 }]);
  await item(mbl._id, { name: 'Ethidium bromide 10 mg/mL', category: 'reagent', casNumber: '1239-45-8', catalogNo: 'E1510-10ML', supplier: 'Sigma-Aldrich', unit: 'mL', unitCost: 120, hazards: ['GHS06', 'GHS08'], storageClass: 'toxic', storageNote: 'Designated EtBr area only. Dispose via charcoal filter.', reorderLevel: 2 }, [{ loc: fridge._id, qty: 10, expDays: 45, ageDays: 200, used: 8.6 }]);
  await item(mbl._id, { name: 'Agarose, molecular biology grade', category: 'reagent', casNumber: '9012-36-6', catalogNo: 'A9539-250G', supplier: 'Sigma-Aldrich', unit: 'g', unitCost: 38, storageClass: 'general', reorderLevel: 50 }, [{ loc: dryShelf._id, qty: 250, expDays: 900, ageDays: 95, used: 172 }]);
  await item(mbl._id, { name: 'Tris base (Trizma®)', category: 'reagent', casNumber: '77-86-1', catalogNo: 'T1503-1KG', supplier: 'Sigma-Aldrich', unit: 'g', unitCost: 6.5, storageClass: 'general', reorderLevel: 200 }, [{ loc: dryShelf._id, qty: 1000, expDays: 1100, ageDays: 100, used: 310 }]);
  await item(mbl._id, { name: 'EDTA disodium salt dihydrate', category: 'reagent', casNumber: '6381-92-6', catalogNo: 'E5134-500G', supplier: 'Sigma-Aldrich', unit: 'g', unitCost: 7.8, hazards: ['GHS08'], storageClass: 'general', reorderLevel: 100 }, [{ loc: dryShelf._id, qty: 500, expDays: 1000, ageDays: 100, used: 120 }]);
  await item(mbl._id, { name: 'Sodium dodecyl sulfate (SDS)', category: 'reagent', casNumber: '151-21-3', catalogNo: 'L3771-100G', supplier: 'Sigma-Aldrich', unit: 'g', unitCost: 22, hazards: ['GHS02', 'GHS05', 'GHS07'], storageClass: 'general', reorderLevel: 25 }, [{ loc: dryShelf._id, qty: 100, expDays: 700, ageDays: 60, used: 41 }]);
  await item(mbl._id, { name: 'Taq DNA Polymerase (5 U/µL)', category: 'reagent', catalogNo: 'M0273L', supplier: 'New England Biolabs', unit: 'µL', unitCost: 95, storageClass: 'cold', storageNote: '−20 °C. Keep on ice, never vortex.', reorderLevel: 100 }, [{ loc: minus20._id, qty: 400, expDays: 22, ageDays: 300, used: 345 }, { loc: minus20._id, qty: 400, expDays: 380, ageDays: 10 }]);
  await item(mbl._id, { name: 'dNTP mix, 10 mM each', category: 'reagent', catalogNo: 'R0192', supplier: 'Thermo Fisher Scientific', unit: 'µL', unitCost: 18, storageClass: 'cold', reorderLevel: 200 }, [{ loc: minus20._id, qty: 1000, expDays: 260, ageDays: 75, used: 860 }]);
  await item(mbl._id, { name: 'SsoAdvanced Universal SYBR Green Supermix', category: 'kit', catalogNo: '1725271', supplier: 'Bio-Rad', unit: 'reactions', unitCost: 120, storageClass: 'cold', reorderLevel: 200 }, [{ loc: minus20._id, qty: 1000, expDays: 150, ageDays: 70, used: 620 }]);
  await item(mbl._id, { name: 'QIAamp DNA Mini Kit', category: 'kit', catalogNo: '51306', supplier: 'QIAGEN', unit: 'preps', unitCost: 410, storageClass: 'general', reorderLevel: 50 }, [{ loc: dryShelf._id, qty: 250, expDays: 400, ageDays: 85, used: 174 }]);
  await item(mbl._id, { name: 'Fetal Bovine Serum, qualified', category: 'biological', catalogNo: '10270106', supplier: 'Gibco', unit: 'mL', unitCost: 28, storageClass: 'cold', storageNote: '−20 °C, avoid repeated freeze-thaw. Aliquot on receipt.', reorderLevel: 100 }, [{ loc: minus20._id, qty: 500, expDays: 12, ageDays: 330, used: 380 }]);
  await item(mbl._id, { name: 'DMEM, high glucose, GlutaMAX™', category: 'reagent', catalogNo: '10566016', supplier: 'Gibco', unit: 'mL', unitCost: 2.3, storageClass: 'cold', reorderLevel: 1000 }, [{ loc: fridge._id, qty: 3000, expDays: 70, ageDays: 50, used: 2350 }]);
  await item(mbl._id, { name: 'Trypsin-EDTA 0.25 %', category: 'reagent', catalogNo: '25200056', supplier: 'Gibco', unit: 'mL', unitCost: 3.1, storageClass: 'cold', reorderLevel: 100 }, [{ loc: fridge._id, qty: 500, expDays: -4, ageDays: 260, used: 330 }]);
  await item(mbl._id, { name: 'Nitrile gloves, size M', category: 'consumable', catalogNo: 'SG-NIT-M', supplier: 'Sempermed', unit: 'boxes', unitCost: 650, storageClass: 'general', reorderLevel: 10 }, [{ loc: dryShelf._id, qty: 30, ageDays: 70, used: 24 }]);
  await item(mbl._id, { name: 'Filter tips 200 µL, sterile', category: 'consumable', catalogNo: '0030078551', supplier: 'Eppendorf', unit: 'racks', unitCost: 520, storageClass: 'general', reorderLevel: 20 }, [{ loc: dryShelf._id, qty: 96, ageDays: 60, used: 61 }]);
  await item(mbl._id, { name: 'Microcentrifuge tubes 1.5 mL', category: 'consumable', catalogNo: '0030120086', supplier: 'Eppendorf', unit: 'bags', unitCost: 310, storageClass: 'general', reorderLevel: 5 }, [{ loc: dryShelf._id, qty: 20, ageDays: 90, used: 11 }]);

  // Analytical Chemistry Lab
  await item(acl._id, { name: 'Acetonitrile, HPLC gradient grade', category: 'chemical', casNumber: '75-05-8', catalogNo: '34851-4L', supplier: 'Honeywell', unit: 'L', unitCost: 2400, hazards: ['GHS02', 'GHS07'], storageClass: 'flammable', reorderLevel: 4 }, [{ loc: aclFlam._id, qty: 8, expDays: 500, ageDays: 60, used: 5.2 }]);
  await item(acl._id, { name: 'Methanol, HPLC grade', category: 'chemical', casNumber: '67-56-1', catalogNo: '34860-4L', supplier: 'Honeywell', unit: 'L', unitCost: 1300, hazards: ['GHS02', 'GHS06', 'GHS08'], storageClass: 'flammable', reorderLevel: 4 }, [{ loc: aclFlam._id, qty: 12, expDays: 520, ageDays: 75, used: 6.1 }]);
  await item(acl._id, { name: 'Acetone, ACS reagent', category: 'chemical', casNumber: '67-64-1', catalogNo: '179124-4L', supplier: 'Sigma-Aldrich', unit: 'L', unitCost: 900, hazards: ['GHS02', 'GHS07'], storageClass: 'flammable', reorderLevel: 2 }, [{ loc: aclFlam._id, qty: 4, expDays: 800, ageDays: 40, used: 1.1 }]);
  await item(acl._id, { name: 'Nitric acid 65 %, trace-metal grade', category: 'chemical', casNumber: '7697-37-2', catalogNo: '1.00456.2500', supplier: 'Merck', unit: 'mL', unitCost: 2.2, hazards: ['GHS03', 'GHS05'], storageClass: 'oxidizer', storageNote: 'Oxidizing acid — never store with organics or solvents.', reorderLevel: 500 }, [{ loc: aclAcid._id, qty: 2500, expDays: 900, ageDays: 120, used: 2140 }]);
  await item(acl._id, { name: 'Sulfuric acid 98 %', category: 'chemical', casNumber: '7664-93-9', catalogNo: '258105-2.5L', supplier: 'Sigma-Aldrich', unit: 'mL', unitCost: 1.1, hazards: ['GHS05'], storageClass: 'corrosive-acid', reorderLevel: 500 }, [{ loc: aclAcid._id, qty: 2500, expDays: 1500, ageDays: 120, used: 420 }]);
  await item(acl._id, { name: 'Potassium permanganate', category: 'chemical', casNumber: '7722-64-7', catalogNo: '223468-500G', supplier: 'Sigma-Aldrich', unit: 'g', unitCost: 4.4, hazards: ['GHS03', 'GHS07', 'GHS09'], storageClass: 'oxidizer', reorderLevel: 100 }, [{ loc: aclOx._id, qty: 500, expDays: 1500, ageDays: 100, used: 85 }]);
  await item(acl._id, { name: 'Potassium hydrogen phthalate (KHP), primary standard', category: 'reagent', casNumber: '877-24-7', catalogNo: '179922-500G', supplier: 'Sigma-Aldrich', unit: 'g', unitCost: 9.5, storageClass: 'general', reorderLevel: 50 }, [{ loc: aclShelf._id, qty: 500, expDays: 1800, ageDays: 150, used: 64 }]);
  await item(acl._id, { name: 'Caffeine certified reference material', category: 'reagent', casNumber: '58-08-2', catalogNo: 'PHR1009-1G', supplier: 'Sigma-Aldrich', unit: 'mg', unitCost: 6, hazards: ['GHS07'], storageClass: 'general', reorderLevel: 200 }, [{ loc: aclShelf._id, qty: 1000, expDays: 25, ageDays: 330, used: 840 }]);
  await item(acl._id, { name: 'Lead standard for AAS, 1000 mg/L', category: 'reagent', catalogNo: '1.19776.0100', supplier: 'Merck', unit: 'mL', unitCost: 35, hazards: ['GHS08'], storageClass: 'toxic', reorderLevel: 20 }, [{ loc: aclShelf._id, qty: 100, expDays: 210, ageDays: 140, used: 46 }]);
  await item(acl._id, { name: 'pH buffer 7.00 (NIST traceable)', category: 'reagent', catalogNo: '33665-500ML', supplier: 'Honeywell', unit: 'mL', unitCost: 1.6, storageClass: 'general', reorderLevel: 200 }, [{ loc: aclShelf._id, qty: 500, expDays: 50, ageDays: 120, used: 410 }]);
  await Counter.create({ _id: 'inventory', seq: inSeq });

  /* ───────────── Samples & storage ───────────── */
  const year = now.getFullYear();
  let sSeq = 0;
  const fill = async (box: { _id: Types.ObjectId; path: string }, count: number, gen: (i: number) => Record<string, unknown>) => {
    const cells: { row: number; col: number }[] = [];
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) cells.push({ row: r, col: c });
    let placed = 0;
    for (const cell of cells) {
      if (placed >= count) break;
      if (rnd() < 0.1) continue; // realistic gaps where tubes were used up
      const d = gen(placed);
      const code = `LB-${year}-${String(++sSeq).padStart(6, '0')}`;
      const smp = await Sample.create({ lab: mbl._id, code, box: box._id, row: cell.row, col: cell.col, ...d });
      await CustodyEvent.create({ sample: smp._id, action: 'registered', to: `${box.path} · ${'ABCDEFGHI'[cell.row]}${cell.col + 1}`, user: d.owner, createdAt: d.collectedAt ?? daysFrom(-30) });
      placed++;
    }
  };
  const accessions = ['Quncho', 'Kora', 'Boset', 'Tsedey', 'Dukem', 'Simada', 'Gola', 'Kena', 'Etsub', 'Heber-1'];
  await fill(boxDNA, 58, (i) => ({ type: 'Genomic DNA', name: `Teff ${pick(accessions)} · plant ${int(1, 24)}`, source: 'Leaf tissue, CTAB extraction', project: P.teff._id, owner: pick([U.dawit, U.liya]), collectedBy: U.dawit, collectedAt: daysFrom(-int(10, 160)), volume: int(30, 100), unit: 'µL', tags: i % 7 === 0 ? ['re-extract'] : [] }));
  await fill(boxRNA, 41, () => ({ type: 'Total RNA', name: `Teff ${pick(accessions)} · ${pick(['control', 'drought day 7', 'drought day 14', 'rewatered'])}`, source: 'Root tissue, TRIzol', project: P.teff._id, owner: U.dawit, collectedBy: U.dawit, collectedAt: daysFrom(-int(5, 90)), volume: int(15, 40), unit: 'µL' }));
  await fill(boxSerum, 34, () => ({ type: 'Serum', name: `Donor ${String(int(1, 400)).padStart(3, '0')} (de-identified)`, source: 'Venous blood, clotted 30 min', project: P.cell._id, owner: U.meron, collectedBy: U.meron, collectedAt: daysFrom(-int(20, 200)), volume: int(200, 500), unit: 'µL', tags: ['IRB-2025-117'] }));
  await fill(boxIso, 47, () => ({ type: 'Bacterial isolate', name: `${pick(['E. coli', 'E. coli', 'K. pneumoniae', 'P. aeruginosa'])} · site ${pick(['A', 'B', 'C', 'D'])}`, source: 'Wastewater influent, MacConkey agar', project: P.amr._id, owner: pick([U.bethlehem, U.samuel]), collectedBy: U.bethlehem, collectedAt: daysFrom(-int(5, 110)), volume: 1000, unit: 'µL', tags: rnd() < 0.4 ? ['ESBL+'] : [] }));
  // A parent with aliquots (lineage demo)
  const parent = await Sample.create({ lab: mbl._id, code: `LB-${year}-${String(++sSeq).padStart(6, '0')}`, type: 'Plasmid DNA', name: 'pET-28a(+) DREB2A construct, maxiprep', source: 'E. coli DH5α maxiprep', project: P.teff._id, owner: U.dawit, collectedBy: U.dawit, collectedAt: daysFrom(-21), volume: 200, unit: 'µL', status: 'in_use' });
  await CustodyEvent.create({ sample: parent._id, action: 'registered', to: 'Unplaced', user: U.dawit, createdAt: daysFrom(-21) });
  const freeDNA = await Sample.find({ box: boxDNA._id }).select('row col').lean();
  const used = new Set(freeDNA.map((x) => `${x.row}:${x.col}`));
  const freeCells: { row: number; col: number }[] = [];
  for (let r = 8; r >= 0 && freeCells.length < 4; r--) for (let c = 8; c >= 0 && freeCells.length < 4; c--) if (!used.has(`${r}:${c}`)) freeCells.push({ row: r, col: c });
  for (let i = 0; i < 4; i++) {
    const child = await Sample.create({ lab: mbl._id, code: `LB-${year}-${String(++sSeq).padStart(6, '0')}`, type: 'Plasmid DNA', name: `pET-28a(+) DREB2A · aliquot ${i + 1}`, project: P.teff._id, owner: U.dawit, volume: 25, unit: 'µL', parent: parent._id, box: boxDNA._id, ...freeCells[i] });
    await CustodyEvent.create({ sample: child._id, action: 'registered', from: parent.code, to: `${boxDNA.path} · ${'ABCDEFGHI'[freeCells[i].row]}${freeCells[i].col + 1}`, user: U.dawit, note: `Aliquot of ${parent.code}`, createdAt: daysFrom(-20) });
  }
  await CustodyEvent.create({ sample: parent._id, action: 'aliquoted', note: '4 × 25 µL into Box 01', user: U.dawit, createdAt: daysFrom(-20) });
  await Sample.updateOne({ _id: parent._id }, { $set: { volume: 100 } });
  // A few disposed/moved histories
  const someIso = await Sample.findOne({ box: boxIso._id }).lean();
  if (someIso) await CustodyEvent.create({ sample: someIso._id, action: 'moved', from: `${boxSerum.path} · I9`, to: `${boxIso.path} · A1`, user: U.bethlehem, note: 'Re-organised isolates into dedicated box', createdAt: daysFrom(-2) });
  await Counter.create({ _id: `sample-${year}`, seq: sSeq });
  log({ at: daysFrom(-25), actor: U.bethlehem, actorName: N.bethlehem, action: 'sample.import', entity: 'Sample', lab: mbl._id, summary: `Imported 47 samples into ${boxIso.path}` });
  log({ at: daysFrom(-20), actor: U.dawit, actorName: N.dawit, action: 'sample.aliquot', entity: 'Sample', entityId: parent._id, lab: mbl._id, summary: `Aliquoted ${parent.code} into 4` });

  /* ───────────── Bookings: 10 weeks of history + 2 weeks ahead ───────────── */
  const certifiedUsers = async (e: { _id: Types.ObjectId; lab: unknown; bookingRules?: { requiresCertification?: boolean | null } | null }) => {
    if (!e.bookingRules?.requiresCertification) return usersByLab[String(e.lab)];
    const certs = await Certification.find({ equipment: e._id, expiresAt: { $gt: daysFrom(-70) } }).lean();
    const keys = Object.keys(U).filter((k) => certs.some((c) => String(c.user) === String(U[k])));
    return keys.length ? keys : usersByLab[String(e.lab)];
  };
  const purposes: Record<string, string[]> = {
    Imaging: ['Live-cell timelapse, HeLa GFP', 'Immunofluorescence, DAPI/FITC', 'Western blot imaging', 'Gel documentation, 1 % agarose'],
    Molecular: ['qPCR, DREB2A expression plate', 'Colony PCR screen', 'blaCTX-M gene panel', 'Mycoplasma PCR, quarterly screen', 'Genotyping SNP panel'],
    'Sample prep': ['Pellet bacterial cultures', 'Nuclear fractionation', 'Exosome isolation', 'Spin down extractions'],
    Spectroscopy: ['Quantify DNA extractions', 'RNA QC before cDNA', 'Absorbance scan 200–800 nm', 'ATR spectra of polymer films', 'Pb and Cd in digests'],
    Containment: ['Passage HEK293 cells', 'Bacterial culture work, BSL-2', 'Serum aliquoting'],
    'Cell culture': ['Maintain HeLa and Vero lines', 'Seed 6-well plates'],
    Weighing: ['Weigh buffer reagents', 'Prepare standards'],
    Chromatography: ['Caffeine calibration curve', 'Chlorogenic acid method development', 'PAH screen of sediment extracts', 'Pesticide residues, QuEChERS extracts'],
    'Wet chemistry': ['Acidity titration', 'KHP standardisation', 'Sediment pH and conductivity'],
  };

  const bookingDocs: Record<string, unknown>[] = [];
  for (const e of [...mblEq, ...aclEq]) {
    const users = await certifiedUsers(e);
    const projects = projByLab[String(e.lab)];
    const busy = ({ Imaging: 0.55, Molecular: 0.7, Chromatography: 0.65, Spectroscopy: 0.6, 'Sample prep': 0.5, Containment: 0.75 } as Record<string, number>)[e.category] ?? 0.35;
    for (let d = -70; d <= 14; d++) {
      if (isWeekend(d)) continue;
      if (String(e._id) === String(E.ultra._id) && d > -3) continue; // in maintenance
      let hour = 8 + int(0, 1);
      while (hour < 17) {
        if (rnd() > busy) {
          hour += 1;
          continue;
        }
        const max = Math.min(e.bookingRules!.maxMinutes!, 240);
        const dur = Math.max(e.bookingRules!.minMinutes!, Math.round((30 + rnd() * (max - 30)) / 15) * 15);
        const start = at(d, hour, pick([0, 0, 15, 30]));
        const end = new Date(start.getTime() + dur * 60000);
        if (end.getTime() > at(d, 19).getTime()) break;
        const who = pick(users);
        let status: string;
        let checkedInAt: Date | undefined;
        let checkedOutAt: Date | undefined;
        if (end < now) {
          const r = rnd();
          status = r < 0.86 ? 'completed' : r < 0.93 ? 'cancelled' : 'no_show';
          if (who === 'samuel' && rnd() < 0.3) status = 'no_show';
          if (status === 'completed') {
            checkedInAt = new Date(start.getTime() + int(-5, 10) * 60000);
            checkedOutAt = new Date(end.getTime() + int(-20, 5) * 60000);
          }
        } else if (start < now) {
          // happening right now — skip here; we add explicit live sessions below
          hour += Math.ceil(dur / 60) + 1;
          continue;
        } else {
          if (start.getTime() - now.getTime() < 2 * 3600_000) {
            hour += 1;
            continue;
          }
          status = e.bookingRules!.requiresApproval && !['yonas', 'meron', 'tigist', 'abel'].includes(who) ? (rnd() < 0.6 ? 'pending' : 'approved') : 'approved';
        }
        bookingDocs.push({
          lab: e.lab,
          equipment: e._id,
          user: U[who],
          project: rnd() < 0.7 ? pick(projects)._id : undefined,
          start,
          end,
          status,
          purpose: pick(purposes[e.category] ?? ['Routine use']),
          checkedInAt,
          checkedOutAt,
          decidedAt: status !== 'pending' ? new Date(start.getTime() - int(1, 4) * DAY) : undefined,
          decidedBy: e.bookingRules!.requiresApproval && status !== 'pending' ? (String(e.lab) === String(mbl._id) ? U.yonas : U.tigist) : undefined,
          cancelReason: status === 'cancelled' ? pick(['Experiment postponed', 'Samples not ready', 'Clashes with lecture']) : undefined,
          createdAt: new Date(start.getTime() - int(1, 6) * DAY),
        });
        hour += Math.ceil(dur / 60) + (rnd() < 0.5 ? 0 : 1);
      }
    }
  }
  // Live sessions: people in the lab right now
  const live = [
    { e: E.cfx, who: 'dawit', from: -50, to: 70, purpose: 'qPCR, DREB2A expression plate 8', project: P.teff._id },
    { e: E.bsc, who: 'bethlehem', from: -25, to: 65, purpose: 'Subculture site C isolates', project: P.amr._id },
    { e: E.hplc, who: 'tigist', from: -120, to: 240, purpose: 'Caffeine calibration curve, 7 levels', project: P.coffee._id },
  ];
  for (const l of live) {
    const start = new Date(now.getTime() + l.from * 60000);
    const end = new Date(now.getTime() + l.to * 60000);
    // remove any generated booking overlapping the live window
    for (let i = bookingDocs.length - 1; i >= 0; i--) {
      const b = bookingDocs[i];
      if (String(b.equipment) === String(l.e._id) && (b.start as Date) < new Date(end.getTime() + 30 * 60000) && (b.end as Date) > new Date(start.getTime() - 30 * 60000)) bookingDocs.splice(i, 1);
    }
    bookingDocs.push({ lab: l.e.lab, equipment: l.e._id, user: U[l.who], project: l.project, start, end, status: 'checked_in', purpose: l.purpose, checkedInAt: new Date(start.getTime() + 3 * 60000), decidedAt: daysFrom(-2), createdAt: daysFrom(-3) });
    await Equipment.updateOne({ _id: l.e._id }, { $set: { status: 'in_use' } });
  }
  // A guaranteed pending request for the demo
  bookingDocs.push({ lab: mbl._id, equipment: E.ti2._id, user: U.liya, project: P.teff._id, start: at(isWeekend(2) ? 4 : 2, 10), end: at(isWeekend(2) ? 4 : 2, 12), status: 'pending', purpose: 'Root hair imaging, drought vs control', createdAt: daysFrom(-0.2) });
  const kept = bookingDocs.filter((b, i) => {
    // final safety net: drop any booking that overlaps an earlier kept one on the same instrument
    for (let j = 0; j < i; j++) {
      const o = bookingDocs[j];
      if (String(o.equipment) === String(b.equipment) && ['pending', 'approved', 'checked_in', 'completed'].includes(o.status as string) && (o.start as Date) < (b.end as Date) && (o.end as Date) > (b.start as Date)) return false;
    }
    return true;
  });
  type BRow = { _id: Types.ObjectId; status: string; equipment: Types.ObjectId; user: Types.ObjectId; lab: Types.ObjectId; start: Date; end: Date; checkedInAt?: Date; checkedOutAt?: Date; createdAt: Date };
  const inserted = (await Booking.insertMany(kept)) as unknown as BRow[];
  // usage minutes from completed sessions
  const usage = new Map<string, number>();
  for (const b of inserted) {
    if (b.status === 'completed' && b.checkedInAt && b.checkedOutAt) usage.set(String(b.equipment), (usage.get(String(b.equipment)) ?? 0) + (b.checkedOutAt.getTime() - b.checkedInAt.getTime()) / 60000);
  }
  for (const [id, m] of usage) await Equipment.updateOne({ _id: id }, { $set: { usageMinutes: Math.round(m) } });
  for (const b of inserted.filter((x) => x.start > daysFrom(-10) && x.start < now).slice(-30)) {
    const key = Object.keys(U).find((k) => String(U[k]) === String(b.user))!;
    const e = [...mblEq, ...aclEq].find((x) => String(x._id) === String(b.equipment))!;
    log({ at: b.createdAt as Date, actor: U[key], actorName: N[key], action: 'booking.create', entity: 'Booking', entityId: b._id, lab: b.lab as Types.ObjectId, summary: `Booked ${e.name}` });
    if (b.status === 'completed' && b.checkedInAt) log({ at: b.checkedInAt, actor: U[key], actorName: N[key], action: 'booking.checkin', entity: 'Booking', entityId: b._id, lab: b.lab as Types.ObjectId, summary: `checkin · ${e.name}` });
    if (b.status === 'no_show') log({ at: new Date(b.start.getTime() + 15 * 60000), actorName: 'System', action: 'booking.no_show', entity: 'Booking', entityId: b._id, lab: b.lab as Types.ObjectId, summary: `No-show on ${e.name}` });
  }

  /* ───────────── Maintenance ───────────── */
  const tickets = [
    { lab: mbl._id, code: 'MT-0001', equipment: E.cent._id, type: 'corrective', priority: 'medium', status: 'resolved', title: 'Lid lock fails to release after run', description: 'Lid stays locked ~2 min after rotor stops. Error code none.', reportedBy: U.liya, assignedTo: U.meron, resolution: 'Cleaned and lubricated lid latch; replaced worn lid seal. Tested 10 cycles OK.', resolvedAt: daysFrom(-30), createdAt: daysFrom(-34) },
    { lab: mbl._id, code: 'MT-0002', equipment: E.ultra._id, type: 'corrective', priority: 'critical', status: 'in_progress', blocksEquipment: true, title: 'Rotor imbalance error during run (Type 70 Ti)', description: 'Run aborted at 45,000 rpm with imbalance error. Tubes were balanced to ±0.05 g. Rotor removed and quarantined pending inspection by Beckman service.', reportedBy: U.bethlehem, assignedTo: U.meron, dueAt: daysFrom(5), createdAt: daysFrom(-3) },
    { lab: mbl._id, code: 'MT-0003', equipment: E.chemi._id, type: 'preventive', priority: 'low', status: 'open', title: 'Replace UV transilluminator bulbs', description: 'Annual preventive replacement; intensity down to 78 % of spec.', reportedBy: U.meron, assignedTo: U.meron, dueAt: daysFrom(12), createdAt: daysFrom(-6) },
    { lab: mbl._id, code: 'MT-0004', equipment: E.bsc._id, type: 'calibration', priority: 'high', status: 'open', title: 'Annual certification — airflow & HEPA integrity test', description: 'External certifier booked. Cabinet certification due in 15 days.', reportedBy: U.yonas, assignedTo: U.meron, dueAt: daysFrom(14), createdAt: daysFrom(-1) },
    { lab: acl._id, code: 'MT-0005', equipment: E.gcms._id, type: 'corrective', priority: 'medium', status: 'waiting_parts', title: 'High column bleed — replace septum and inlet liner', description: 'Baseline rising above 300 °C. Ordered Agilent 5190-2293 liners and BTO septa.', reportedBy: U.abel, assignedTo: U.abel, createdAt: daysFrom(-8) },
    { lab: acl._id, code: 'MT-0006', equipment: E.ph._id, type: 'calibration', priority: 'medium', status: 'open', title: 'Monthly 3-point calibration overdue', description: 'pH 4.01 / 7.00 / 10.01 calibration and slope check.', reportedBy: U.tigist, assignedTo: U.abel, createdAt: daysFrom(-2) },
  ];
  // Backdate updatedAt too: resolved tickets were last touched when resolved, open ones a little after creation.
  await MaintenanceTicket.collection.insertMany(
    tickets.map((t) => ({ blocksEquipment: false, ...t, updatedAt: (t as { resolvedAt?: Date }).resolvedAt ?? new Date(Math.min(Date.now(), (t.createdAt as Date).getTime() + 6 * 3600_000)) })),
  );
  await Counter.create({ _id: 'ticket', seq: tickets.length });
  for (const t of tickets) log({ at: t.createdAt, actor: t.reportedBy, actorName: Object.keys(U).map((k) => (String(U[k]) === String(t.reportedBy) ? N[k] : '')).join(''), action: 'maintenance.create', entity: 'MaintenanceTicket', lab: t.lab, summary: `${t.code} ${t.title}` });

  /* ───────────── Incidents ───────────── */
  await Incident.insertMany([
    { lab: mbl._id, code: 'INC-0001', location: r204._id, type: 'spill', severity: 'minor', title: 'Ethidium-bromide gel dropped near bench 3', description: 'Gel slipped from tray during transfer. Area cordoned, cleaned with absorbent pads and checked under UV.', reportedBy: U.liya, status: 'closed', occurredAt: daysFrom(-41), actions: [{ text: 'Decontaminate bench & floor, UV check', done: true, by: U.meron, at: daysFrom(-41) }, { text: 'Add gel-tray carrier to EtBr station', done: true, by: U.yonas, at: daysFrom(-35) }] },
    { lab: mbl._id, code: 'INC-0002', location: r206._id, type: 'injury', severity: 'moderate', title: 'Needle-stick while aliquoting serum', description: 'Superficial puncture through glove while recapping. First aid given; occupational health informed. Serum was from screened donor.', reportedBy: U.meron, status: 'investigating', occurredAt: daysFrom(-9), actions: [{ text: 'Occupational health follow-up', done: true, by: U.yonas, at: daysFrom(-8) }, { text: 'Remove recapping from SOP-BIO-04; add sharps container to BSC', done: false, by: U.yonas, at: daysFrom(-8) }] },
    { lab: acl._id, code: 'INC-0003', location: r107._id, type: 'near_miss', severity: 'moderate', title: 'Fume-hood low-airflow alarm during HNO₃ digestion', description: 'Alarm sounded during run 3 of sediment digestion; sash lowered and run paused. Facilities found a slipping exhaust-fan belt.', reportedBy: U.natnael, status: 'open', occurredAt: daysFrom(-9), actions: [{ text: 'Facilities to replace exhaust fan belt', done: false, by: U.tigist, at: daysFrom(-8) }] },
    { lab: mbl._id, code: 'INC-0004', location: r210._id, type: 'equipment', severity: 'minor', title: '−80 °C freezer door left ajar overnight', description: 'Temperature rose to −62 °C. Samples assessed as unaffected. Door alarm volume increased.', reportedBy: U.dawit, status: 'closed', occurredAt: daysFrom(-63), actions: [{ text: 'Raise door alarm volume, add sign', done: true, by: U.meron, at: daysFrom(-62) }] },
  ]);
  await Counter.create({ _id: 'incident', seq: 4 });

  /* ───────────── Notifications ───────────── */
  await Notification.insertMany([
    { user: U.yonas, lab: mbl._id, type: 'booking.pending', title: 'Liya Tadesse requested Nikon Eclipse Ti2-E', body: 'Root hair imaging, drought vs control', link: '/bookings?tab=approvals', tone: 'warning', createdAt: daysFrom(-0.2) },
    { user: U.yonas, lab: mbl._id, type: 'maintenance.new', title: 'Critical fault: Beckman Optima XPN-100', body: 'Rotor imbalance error during run (Type 70 Ti)', link: '/maintenance', tone: 'danger', createdAt: daysFrom(-3) },
    { user: U.yonas, lab: mbl._id, type: 'incident.new', title: 'Incident reported: Needle-stick while aliquoting serum', body: 'moderate · injury', link: '/incidents', tone: 'danger', createdAt: daysFrom(-9), readAt: daysFrom(-9) },
    { user: U.liya, lab: mbl._id, type: 'certification.granted', title: "You're certified on Bio-Rad CFX96 Touch", body: 'You can book it now.', link: `/equipment/${E.cfx._id}`, tone: 'success', createdAt: daysFrom(-50), readAt: daysFrom(-49) },
    { user: U.samuel, lab: mbl._id, type: 'booking.no_show', title: 'Marked as no-show: Thermo NanoDrop One', body: "You didn't check in. Repeated no-shows lower your reliability score.", link: '/bookings', tone: 'danger', createdAt: daysFrom(-4) },
    { user: U.meron, lab: mbl._id, type: 'maintenance.assigned', title: 'Assigned to you: MT-0002', body: 'Beckman Optima XPN-100 — rotor imbalance', link: '/maintenance', tone: 'info', createdAt: daysFrom(-3) },
  ]);

  /* ───────────── Audit chain (historical, in time order) ───────────── */
  auditEvents.sort((a, b) => a.at.getTime() - b.at.getTime());
  let prev = GENESIS;
  const rows = auditEvents.map((e, i) => {
    const payload = { seq: i + 1, actor: e.actor, action: e.action, entity: e.entity, entityId: e.entityId ? String(e.entityId) : undefined, lab: e.lab, summary: e.summary, diff: undefined, createdAt: e.at };
    const hash = hashEntry(prev, payload);
    const row = { ...payload, actorName: e.actorName, prevHash: prev, hash, ip: '10.12.4.' + int(10, 200) };
    prev = hash;
    return row;
  });
  await AuditLog.insertMany(rows);

  const counts = {
    users: await User.countDocuments(),
    equipment: await Equipment.countDocuments(),
    bookings: await Booking.countDocuments(),
    inventoryItems: await InventoryItem.countDocuments(),
    lots: await InventoryLot.countDocuments(),
    movements: await StockMovement.countDocuments(),
    samples: await Sample.countDocuments(),
    auditEntries: await AuditLog.countDocuments(),
  };
  console.log('✓ seeded', counts);
  console.log('  sign in with any of: hanna@ (admin) · yonas@ (manager) · meron@ (technician) · dawit@ (researcher) · liya@ (student) · rahel@ (auditor) — all @labo.dev / labo1234');
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
