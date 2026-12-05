import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  ClubCheer,
  ClubCheerKind,
  ClubMemberCard,
  ClubSquad,
  PlayerProfile,
  TrainingCheckIn,
  TrainingPhotoMoment,
  TrainingPhotoTag,
} from '../types';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { toLocalDateKey } from './pitchSmart';

const IDB_NAME = 'diamond_club_photos_v1';
const IDB_STORE = 'moments';
const MAX_PHOTO_DATA_URL_LEN = 340_000;

export const TRAINING_PHOTO_TAGS: {
  id: TrainingPhotoTag;
  label: string;
}[] = [
  { id: 'batting', label: '打击训练' },
  { id: 'pitching', label: '投球牛棚' },
  { id: 'fielding', label: '守备传接' },
  { id: 'physical', label: '体能跑垒' },
  { id: 'game', label: '比赛纪念' },
];

export const CLUB_CHEER_OPTIONS: {
  kind: ClubCheerKind;
  label: string;
  shortLabel: string;
}[] = [
  { kind: 'highfive', label: '击掌加油', shortLabel: '击掌' },
  { kind: 'rolemodel', label: '榜样力量', shortLabel: '榜样' },
  { kind: 'armcare', label: '护臂达人', shortLabel: '护臂' },
];

export function normalizeClubCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

export function generateInviteCode(ageGroup = 'U10'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 4; i++) {
    rand += chars[Math.floor(Math.random() * chars.length)];
  }
  const cleanAge = ageGroup.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'U10';
  return `${cleanAge}${rand}`.slice(0, 8);
}

export interface WeeklyEffortSummary {
  weeklyXp: number;
  weeklyMinutes: number;
  weeklySwings: number;
  weeklyCheckIns: number;
  lastTrainedDate: string;
}

/**
 * Duolingo-style effort score over the rolling last 7 days so every child
 * can climb the leaderboard through consistency & hustle rather than innate talent.
 */
export function computeWeeklyEffortSummary(
  checkIns: TrainingCheckIn[],
  streakDays: number,
  weeklyPhotoCount: number,
): WeeklyEffortSummary {
  const now = new Date();
  const validDates = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    validDates.add(toLocalDateKey(d));
  }

  let weeklyMinutes = 0;
  let weeklySwings = 0;
  let weeklyDrills = 0;
  let weeklyCheckIns = 0;
  let lastTrainedDate = '';

  for (const item of checkIns) {
    if (item.dateKey > lastTrainedDate) {
      lastTrainedDate = item.dateKey;
    }
    if (validDates.has(item.dateKey)) {
      weeklyCheckIns += 1;
      weeklyMinutes += Math.max(0, Math.round(item.minutes || 0));
      weeklySwings += Math.max(0, Math.round(item.swings || 0));
      weeklyDrills += Math.max(0, Math.round(item.drillsCompleted || 0));
    }
  }

  const weeklyXp = Math.min(
    100000,
    Math.round(
      weeklyCheckIns * 30 +
        weeklyDrills * 15 +
        weeklyMinutes * 2 +
        Math.floor(weeklySwings / 2) +
        Math.min(14, Math.max(0, streakDays)) * 10 +
        Math.min(10, Math.max(0, weeklyPhotoCount)) * 25,
    ),
  );

  return {
    weeklyXp,
    weeklyMinutes: Math.min(10000, weeklyMinutes),
    weeklySwings: Math.min(50000, weeklySwings),
    weeklyCheckIns: Math.min(14, weeklyCheckIns),
    lastTrainedDate: lastTrainedDate.slice(0, 16),
  };
}

/**
 * Compresses an uploaded iPhone/camera photo into a crisp JPEG data URL strictly
 * below 340KB so it fits safely in IndexedDB and Firestore per-moment documents.
 */
export async function compressTrainingPhotoFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('请选择 JPG、PNG 或手机相册照片。');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('照片读取失败，请换一张再试。'));
      el.src = bitmapUrl;
    });

    const tryEncode = (maxDim: number, quality: number): string => {
      const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight, 1));
      const w = Math.max(120, Math.round(img.naturalWidth * ratio));
      const h = Math.max(120, Math.round(img.naturalHeight * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('浏览器不支持图片处理。');
      ctx.fillStyle = '#0F1C34';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL('image/jpeg', quality);
    };

    const presets: [number, number][] = [
      [960, 0.78],
      [840, 0.72],
      [720, 0.65],
      [600, 0.58],
    ];
    for (const [dim, q] of presets) {
      const encoded = tryEncode(dim, q);
      if (encoded.length <= MAX_PHOTO_DATA_URL_LEN) {
        return encoded;
      }
    }
    throw new Error('照片体积过大，请换一张或裁剪后重试。');
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

/* -------------------------------------------------------------------------- */
/* Local IndexedDB Photo Cache (instant offline & solo training photo album)  */
/* -------------------------------------------------------------------------- */

function openMomentsDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadLocalPhotoMoments(): Promise<TrainingPhotoMoment[]> {
  const database = await openMomentsDb();
  if (!database) return [];
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result)
          ? (req.result as TrainingPhotoMoment[])
          : [];
        list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        resolve(list.slice(0, 80));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveLocalPhotoMoment(moment: TrainingPhotoMoment): Promise<void> {
  const database = await openMomentsDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(moment);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteLocalPhotoMoment(momentId: string): Promise<void> {
  const database = await openMomentsDb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(momentId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Firestore Club Squad, Teammate Leaderboard, Cheers & Shared Photo Wall     */
/* -------------------------------------------------------------------------- */

function toMs(ts: unknown): number {
  if (ts && typeof (ts as { toMillis?: unknown }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  return Date.now();
}

function buildSanitizedMemberFields(input: {
  uid: string;
  clubCode: string;
  profile: PlayerProfile;
  avatarUrl: string | null;
  ovr: number;
  streakDays: number;
  effort: WeeklyEffortSummary;
  totalPhotos: number;
}) {
  const cleanAvatar =
    typeof input.avatarUrl === 'string' &&
    /^data:image\/(jpeg|png|webp);base64,/.test(input.avatarUrl) &&
    input.avatarUrl.length <= 150_000
      ? input.avatarUrl
      : '';
  return {
    uid: input.uid,
    clubCode: input.clubCode,
    name: (input.profile.name || '小球员').trim().slice(0, 40) || '小球员',
    jerseyNumber: Math.max(0, Math.min(99, Math.round(input.profile.jerseyNumber || 0))),
    position: (input.profile.position || 'SS').trim().slice(0, 32) || 'SS',
    ageGroup: (input.profile.ageGroup || 'U10').trim().slice(0, 16) || 'U10',
    avatarUrl: cleanAvatar,
    ovr: Math.max(40, Math.min(99, Math.round(input.ovr || 50))),
    streakDays: Math.max(0, Math.min(3650, Math.round(input.streakDays || 0))),
    weeklyXp: Math.max(0, Math.min(100000, Math.round(input.effort.weeklyXp || 0))),
    weeklyMinutes: Math.max(0, Math.min(10000, Math.round(input.effort.weeklyMinutes || 0))),
    weeklySwings: Math.max(0, Math.min(50000, Math.round(input.effort.weeklySwings || 0))),
    weeklyCheckIns: Math.max(0, Math.min(14, Math.round(input.effort.weeklyCheckIns || 0))),
    totalPhotos: Math.max(0, Math.min(1000, Math.round(input.totalPhotos || 0))),
    lastTrainedDate: input.effort.lastTrainedDate.slice(0, 16),
  };
}

export async function createClubSquad(input: {
  uid: string;
  name: string;
  ageGroup: string;
  city: string;
  desiredCode?: string;
  weeklyGoalSwings?: number;
  weeklyGoalCheckIns?: number;
  profile: PlayerProfile;
  avatarUrl: string | null;
  ovr: number;
  streakDays: number;
  effort: WeeklyEffortSummary;
  totalPhotos: number;
}): Promise<ClubSquad> {
  const cleanName = input.name.trim().slice(0, 60);
  if (!cleanName) throw new Error('请输入球队或俱乐部名称。');
  const cleanAge = input.ageGroup.trim().slice(0, 16) || 'U10';
  const cleanCity = input.city.trim().slice(0, 40);
  const goalSwings = Math.max(50, Math.min(50000, Math.round(input.weeklyGoalSwings ?? 600)));
  const goalCheckIns = Math.max(1, Math.min(500, Math.round(input.weeklyGoalCheckIns ?? 15)));

  let clubCode = normalizeClubCode(input.desiredCode || '');
  if (clubCode.length < 4) {
    clubCode = generateInviteCode(cleanAge);
  }

  const clubPath = `clubs/${clubCode}`;
  const clubRef = doc(db, 'clubs', clubCode);

  try {
    const existingSnap = await getDoc(clubRef);
    if (existingSnap.exists()) {
      // Auto-regenerate if random code collided, or tell user if custom code is taken
      if (input.desiredCode && normalizeClubCode(input.desiredCode).length >= 4) {
        throw new Error(`邀请码「${clubCode}」已被使用，请换一个或留空自动生成。`);
      }
      clubCode = generateInviteCode(cleanAge);
    }

    const finalClubRef = doc(db, 'clubs', clubCode);
    await setDoc(finalClubRef, {
      clubCode,
      name: cleanName,
      ageGroup: cleanAge,
      city: cleanCity,
      founderUid: input.uid,
      captainUid: input.uid,
      weeklyGoalSwings: goalSwings,
      weeklyGoalCheckIns: goalCheckIns,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const memberFields = buildSanitizedMemberFields({
      uid: input.uid,
      clubCode,
      profile: input.profile,
      avatarUrl: input.avatarUrl,
      ovr: input.ovr,
      streakDays: input.streakDays,
      effort: input.effort,
      totalPhotos: input.totalPhotos,
    });
    await setDoc(doc(db, 'clubs', clubCode, 'members', input.uid), {
      ...memberFields,
      role: 'captain',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      clubCode,
      name: cleanName,
      ageGroup: cleanAge,
      city: cleanCity,
      founderUid: input.uid,
      captainUid: input.uid,
      weeklyGoalSwings: goalSwings,
      weeklyGoalCheckIns: goalCheckIns,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('邀请码')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, clubPath);
  }
}

export async function joinClubSquad(input: {
  uid: string;
  rawCode: string;
  profile: PlayerProfile;
  avatarUrl: string | null;
  ovr: number;
  streakDays: number;
  effort: WeeklyEffortSummary;
  totalPhotos: number;
}): Promise<ClubSquad> {
  const clubCode = normalizeClubCode(input.rawCode);
  if (clubCode.length < 4) {
    throw new Error('请输入 4–12 位球队邀请码（字母或数字）。');
  }

  const clubPath = `clubs/${clubCode}`;
  const clubRef = doc(db, 'clubs', clubCode);
  try {
    const snap = await getDoc(clubRef);
    if (!snap.exists()) {
      throw new Error(`未找到邀请码为「${clubCode}」的球队，请向队长或家长核对。`);
    }
    const data = snap.data();
    const memberRef = doc(db, 'clubs', clubCode, 'members', input.uid);
    const existingMember = await getDoc(memberRef);
    const memberFields = buildSanitizedMemberFields({
      uid: input.uid,
      clubCode,
      profile: input.profile,
      avatarUrl: input.avatarUrl,
      ovr: input.ovr,
      streakDays: input.streakDays,
      effort: input.effort,
      totalPhotos: input.totalPhotos,
    });

    if (existingMember.exists()) {
      await updateDoc(memberRef, {
        name: memberFields.name,
        jerseyNumber: memberFields.jerseyNumber,
        position: memberFields.position,
        ageGroup: memberFields.ageGroup,
        avatarUrl: memberFields.avatarUrl,
        ovr: memberFields.ovr,
        streakDays: memberFields.streakDays,
        weeklyXp: memberFields.weeklyXp,
        weeklyMinutes: memberFields.weeklyMinutes,
        weeklySwings: memberFields.weeklySwings,
        weeklyCheckIns: memberFields.weeklyCheckIns,
        totalPhotos: memberFields.totalPhotos,
        lastTrainedDate: memberFields.lastTrainedDate,
        updatedAt: serverTimestamp(),
      });
    } else {
      const role = data.founderUid === input.uid ? 'captain' : 'member';
      await setDoc(memberRef, {
        ...memberFields,
        role,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return {
      clubCode,
      name: String(data.name || '棒球俱乐部'),
      ageGroup: String(data.ageGroup || 'U10'),
      city: String(data.city || ''),
      founderUid: String(data.founderUid || ''),
      captainUid: String(data.captainUid || ''),
      weeklyGoalSwings: Number(data.weeklyGoalSwings || 600),
      weeklyGoalCheckIns: Number(data.weeklyGoalCheckIns || 15),
      createdAtMs: toMs(data.createdAt),
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('未找到邀请码')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, clubPath);
  }
}

export async function syncMyClubMemberCard(input: {
  uid: string;
  clubCode: string;
  profile: PlayerProfile;
  avatarUrl: string | null;
  ovr: number;
  streakDays: number;
  effort: WeeklyEffortSummary;
  totalPhotos: number;
}): Promise<void> {
  const clubCode = normalizeClubCode(input.clubCode);
  if (clubCode.length < 4) return;
  const memberPath = `clubs/${clubCode}/members/${input.uid}`;
  const memberRef = doc(db, 'clubs', clubCode, 'members', input.uid);
  const fields = buildSanitizedMemberFields({
    uid: input.uid,
    clubCode,
    profile: input.profile,
    avatarUrl: input.avatarUrl,
    ovr: input.ovr,
    streakDays: input.streakDays,
    effort: input.effort,
    totalPhotos: input.totalPhotos,
  });

  try {
    await updateDoc(memberRef, {
      name: fields.name,
      jerseyNumber: fields.jerseyNumber,
      position: fields.position,
      ageGroup: fields.ageGroup,
      avatarUrl: fields.avatarUrl,
      ovr: fields.ovr,
      streakDays: fields.streakDays,
      weeklyXp: fields.weeklyXp,
      weeklyMinutes: fields.weeklyMinutes,
      weeklySwings: fields.weeklySwings,
      weeklyCheckIns: fields.weeklyCheckIns,
      totalPhotos: fields.totalPhotos,
      lastTrainedDate: fields.lastTrainedDate,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const code =
      typeof (err as { code?: unknown })?.code === 'string'
        ? (err as { code: string }).code
        : '';
    if (code === 'not-found') {
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, memberPath);
  }
}

export async function leaveClubSquad(uid: string, clubCodeRaw: string): Promise<void> {
  const clubCode = normalizeClubCode(clubCodeRaw);
  if (clubCode.length < 4) return;
  const memberPath = `clubs/${clubCode}/members/${uid}`;
  try {
    await deleteDoc(doc(db, 'clubs', clubCode, 'members', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, memberPath);
  }
}

export async function setTeammateCaptainRole(
  clubCodeRaw: string,
  targetUid: string,
  nextRole: 'captain' | 'member',
): Promise<void> {
  const clubCode = normalizeClubCode(clubCodeRaw);
  if (clubCode.length < 4) return;
  const memberPath = `clubs/${clubCode}/members/${targetUid}`;
  try {
    await updateDoc(doc(db, 'clubs', clubCode, 'members', targetUid), {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    if (nextRole === 'captain') {
      await updateDoc(doc(db, 'clubs', clubCode), {
        captainUid: targetUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, memberPath);
  }
}

export async function loadClubDashboard(clubCodeRaw: string): Promise<{
  club: ClubSquad | null;
  members: ClubMemberCard[];
  cheers: ClubCheer[];
  moments: TrainingPhotoMoment[];
}> {
  const clubCode = normalizeClubCode(clubCodeRaw);
  if (clubCode.length < 4) {
    return { club: null, members: [], cheers: [], moments: [] };
  }

  const clubPath = `clubs/${clubCode}`;
  try {
    const clubSnap = await getDoc(doc(db, 'clubs', clubCode));
    if (!clubSnap.exists()) {
      return { club: null, members: [], cheers: [], moments: [] };
    }
    const cd = clubSnap.data();
    const club: ClubSquad = {
      clubCode,
      name: String(cd.name || '棒球俱乐部'),
      ageGroup: String(cd.ageGroup || 'U10'),
      city: String(cd.city || ''),
      founderUid: String(cd.founderUid || ''),
      captainUid: String(cd.captainUid || ''),
      weeklyGoalSwings: Number(cd.weeklyGoalSwings || 600),
      weeklyGoalCheckIns: Number(cd.weeklyGoalCheckIns || 15),
      createdAtMs: toMs(cd.createdAt),
    };

    const [membersSnap, cheersSnap, momentsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'clubs', clubCode, 'members'),
          where('clubCode', '==', clubCode),
          limit(60),
        ),
      ),
      getDocs(
        query(
          collection(db, 'clubs', clubCode, 'cheers'),
          where('clubCode', '==', clubCode),
          limit(200),
        ),
      ),
      getDocs(
        query(
          collection(db, 'clubs', clubCode, 'moments'),
          where('clubCode', '==', clubCode),
          limit(40),
        ),
      ),
    ]);

    const members: ClubMemberCard[] = membersSnap.docs.map((d) => {
      const m = d.data();
      return {
        uid: String(m.uid || d.id),
        clubCode,
        name: String(m.name || '队友'),
        jerseyNumber: Number(m.jerseyNumber || 0),
        position: String(m.position || 'SS'),
        ageGroup: String(m.ageGroup || 'U10'),
        role: m.role === 'captain' ? 'captain' : 'member',
        avatarUrl: typeof m.avatarUrl === 'string' ? m.avatarUrl : '',
        ovr: Number(m.ovr || 50),
        streakDays: Number(m.streakDays || 0),
        weeklyXp: Number(m.weeklyXp || 0),
        weeklyMinutes: Number(m.weeklyMinutes || 0),
        weeklySwings: Number(m.weeklySwings || 0),
        weeklyCheckIns: Number(m.weeklyCheckIns || 0),
        totalPhotos: Number(m.totalPhotos || 0),
        lastTrainedDate: String(m.lastTrainedDate || ''),
        joinedAtMs: toMs(m.joinedAt),
        updatedAtMs: toMs(m.updatedAt),
      };
    });
    members.sort((a, b) => b.weeklyXp - a.weeklyXp || b.streakDays - a.streakDays);

    const cheers: ClubCheer[] = cheersSnap.docs.map((d) => {
      const c = d.data();
      return {
        id: String(c.id || d.id),
        clubCode,
        fromUid: String(c.fromUid || ''),
        fromName: String(c.fromName || '队友'),
        toUid: String(c.toUid || ''),
        toName: String(c.toName || '队友'),
        kind:
          c.kind === 'rolemodel' || c.kind === 'armcare' ? c.kind : 'highfive',
        dateKey: String(c.dateKey || ''),
        createdAtMs: toMs(c.createdAt),
      };
    });
    cheers.sort((a, b) => b.createdAtMs - a.createdAtMs);

    const moments: TrainingPhotoMoment[] = momentsSnap.docs.map((d) => {
      const p = d.data();
      return {
        id: String(p.id || d.id),
        ownerId: String(p.ownerId || ''),
        clubCode,
        authorName: String(p.authorName || '队友'),
        authorJersey: Number(p.authorJersey || 0),
        authorPosition: String(p.authorPosition || 'SS'),
        ageGroup: String(p.ageGroup || 'U10'),
        dateKey: String(p.dateKey || ''),
        tag:
          p.tag === 'pitching' ||
          p.tag === 'fielding' ||
          p.tag === 'physical' ||
          p.tag === 'game'
            ? p.tag
            : 'batting',
        caption: String(p.caption || ''),
        photoUrl: String(p.photoUrl || ''),
        minutes: Number(p.minutes || 0),
        swings: Number(p.swings || 0),
        createdAtMs: toMs(p.createdAt),
      };
    });
    moments.sort((a, b) => b.createdAtMs - a.createdAtMs);

    return { club, members, cheers, moments };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, clubPath);
  }
}

export async function sendTeammateCheer(input: {
  clubCode: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  kind: ClubCheerKind;
}): Promise<ClubCheer> {
  const clubCode = normalizeClubCode(input.clubCode);
  const dateKey = toLocalDateKey();
  const cheerId = `${input.fromUid.slice(0, 18)}_${input.toUid.slice(0, 18)}_${dateKey}_${input.kind}`;
  const path = `clubs/${clubCode}/cheers/${cheerId}`;
  try {
    await setDoc(doc(db, 'clubs', clubCode, 'cheers', cheerId), {
      id: cheerId,
      clubCode,
      fromUid: input.fromUid,
      fromName: input.fromName.trim().slice(0, 40) || '队友',
      toUid: input.toUid,
      toName: input.toName.trim().slice(0, 40) || '队友',
      kind: input.kind,
      dateKey,
      createdAt: serverTimestamp(),
    });
    return {
      id: cheerId,
      clubCode,
      fromUid: input.fromUid,
      fromName: input.fromName.trim().slice(0, 40) || '队友',
      toUid: input.toUid,
      toName: input.toName.trim().slice(0, 40) || '队友',
      kind: input.kind,
      dateKey,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadPersonalCloudMoments(
  uid: string,
): Promise<TrainingPhotoMoment[]> {
  const path = `users/${uid}/moments`;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', uid, 'moments'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(40),
      ),
    );
    return snap.docs.map((d) => {
      const p = d.data();
      return {
        id: String(p.id || d.id),
        ownerId: String(p.ownerId || uid),
        clubCode: String(p.clubCode || ''),
        authorName: String(p.authorName || '我'),
        authorJersey: Number(p.authorJersey || 0),
        authorPosition: String(p.authorPosition || 'SS'),
        ageGroup: String(p.ageGroup || 'U10'),
        dateKey: String(p.dateKey || ''),
        tag:
          p.tag === 'pitching' ||
          p.tag === 'fielding' ||
          p.tag === 'physical' ||
          p.tag === 'game'
            ? p.tag
            : 'batting',
        caption: String(p.caption || ''),
        photoUrl: String(p.photoUrl || ''),
        minutes: Number(p.minutes || 0),
        swings: Number(p.swings || 0),
        createdAtMs: toMs(p.createdAt),
      };
    });
  } catch {
    // Non-blocking fallback to IndexedDB local photos if index/network unavailable
    return [];
  }
}

export async function uploadTrainingPhotoMoment(input: {
  uid: string | null;
  clubCode: string;
  shareToClub: boolean;
  profile: PlayerProfile;
  tag: TrainingPhotoTag;
  caption: string;
  photoUrl: string;
  minutes: number;
  swings: number;
}): Promise<TrainingPhotoMoment> {
  const dateKey = toLocalDateKey();
  const id = `mom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const cleanClubCode = input.shareToClub ? normalizeClubCode(input.clubCode) : '';
  const ownerId = input.uid || 'local-athlete';

  const baseMoment: TrainingPhotoMoment = {
    id,
    ownerId,
    clubCode: cleanClubCode,
    authorName: (input.profile.name || '小球员').trim().slice(0, 40) || '小球员',
    authorJersey: Math.max(0, Math.min(99, Math.round(input.profile.jerseyNumber || 0))),
    authorPosition: (input.profile.position || 'SS').trim().slice(0, 32) || 'SS',
    ageGroup: (input.profile.ageGroup || 'U10').trim().slice(0, 16) || 'U10',
    dateKey,
    tag: input.tag,
    caption: input.caption.trim().slice(0, 140),
    photoUrl: input.photoUrl,
    minutes: Math.max(0, Math.min(600, Math.round(input.minutes || 0))),
    swings: Math.max(0, Math.min(2000, Math.round(input.swings || 0))),
    createdAtMs: Date.now(),
  };

  // Always persist locally in IndexedDB first so memories are instant & never lost
  await saveLocalPhotoMoment(baseMoment);

  if (input.uid) {
    // 1. Personal cloud archive (/users/{uid}/moments/{id})
    try {
      await setDoc(doc(db, 'users', input.uid, 'moments', id), {
        id: baseMoment.id,
        ownerId: input.uid,
        clubCode: '',
        authorName: baseMoment.authorName,
        authorJersey: baseMoment.authorJersey,
        authorPosition: baseMoment.authorPosition,
        ageGroup: baseMoment.ageGroup,
        dateKey: baseMoment.dateKey,
        tag: baseMoment.tag,
        caption: baseMoment.caption,
        photoUrl: baseMoment.photoUrl,
        minutes: baseMoment.minutes,
        swings: baseMoment.swings,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking: local copy already saved
    }

    // 2. Shared Club Photo Wall (/clubs/{clubCode}/moments/{id})
    if (cleanClubCode.length >= 4) {
      const clubMomentPath = `clubs/${cleanClubCode}/moments/${id}`;
      try {
        await setDoc(doc(db, 'clubs', cleanClubCode, 'moments', id), {
          id: baseMoment.id,
          ownerId: input.uid,
          clubCode: cleanClubCode,
          authorName: baseMoment.authorName,
          authorJersey: baseMoment.authorJersey,
          authorPosition: baseMoment.authorPosition,
          ageGroup: baseMoment.ageGroup,
          dateKey: baseMoment.dateKey,
          tag: baseMoment.tag,
          caption: baseMoment.caption,
          photoUrl: baseMoment.photoUrl,
          minutes: baseMoment.minutes,
          swings: baseMoment.swings,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, clubMomentPath);
      }
    }
  }

  return baseMoment;
}

export async function deleteTrainingPhotoMoment(input: {
  uid: string | null;
  moment: TrainingPhotoMoment;
}): Promise<void> {
  await deleteLocalPhotoMoment(input.moment.id);

  if (input.uid) {
    try {
      await deleteDoc(doc(db, 'users', input.uid, 'moments', input.moment.id));
    } catch {
      // Ignore if personal doc didn't exist
    }

    const clubCode = normalizeClubCode(input.moment.clubCode);
    if (clubCode.length >= 4) {
      try {
        await deleteDoc(doc(db, 'clubs', clubCode, 'moments', input.moment.id));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `clubs/${clubCode}/moments/${input.moment.id}`,
        );
      }
    }
  }
}
