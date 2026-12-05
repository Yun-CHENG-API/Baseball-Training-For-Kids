import type { OneDriveAccount } from '../types';
import {
  triggerFileDownload,
  type LocalArchiveBackup,
} from './growthAnalytics';
import { toLocalDateKey } from './pitchSmart';

/**
 * Saves the full multi-year JSON archive using iOS / iPadOS native Share Sheet
 * ("存储到“文件”" -> iCloud Drive) when supported, falling back cleanly to
 * a standard file download on desktop browsers.
 */
export async function shareBackupToICloud(
  backup: LocalArchiveBackup,
  playerName: string,
): Promise<{
  method: 'share' | 'download';
  cancelled?: boolean;
  fileName: string;
}> {
  const safeName = (playerName || '球员').replace(/[\\/:*?"<>|]/g, '_');
  const fileName = `${safeName}-棒球成长档案-${toLocalDateKey()}.json`;
  const jsonText = JSON.stringify(backup, null, 2);

  try {
    if (
      typeof File !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      const file = new File([jsonText], fileName, {
        type: 'application/json',
      });
      const canShareFiles =
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });

      if (canShareFiles) {
        await navigator.share({
          files: [file],
          title: `${safeName} 的棒球成长档案`,
          text: '在分享菜单中选择「存储到“文件”」即可直接保存到 iCloud 云盘。',
        });
        return { method: 'share', fileName };
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { method: 'share', cancelled: true, fileName };
    }
    // Fall through to standard download if native share failed unexpectedly
  }

  triggerFileDownload(jsonText, fileName, 'application/json;charset=utf-8;');
  return { method: 'download', fileName };
}

function buildOneDriveHeaders(
  sessionToken: string | null,
  includeJson = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }
  return headers;
}

export interface OneDriveStatusResponse {
  configured: boolean;
  connected: boolean;
  redirectUri: string;
  account: OneDriveAccount | null;
  lastBackupAt: number | null;
  lastBackupSize: number | null;
}

export async function fetchOneDriveStatus(
  sessionToken: string | null,
): Promise<OneDriveStatusResponse> {
  const res = await fetch('/api/onedrive/status', {
    credentials: 'include',
    headers: buildOneDriveHeaders(sessionToken),
  });
  if (!res.ok) {
    throw new Error('无法检测 OneDrive 同步状态');
  }
  return (await res.json()) as OneDriveStatusResponse;
}

export async function fetchOneDriveAuthUrl(): Promise<{
  url: string;
  redirectUri: string;
}> {
  const res = await fetch('/api/onedrive/auth-url', {
    credentials: 'include',
  });
  const payload = (await res.json()) as {
    url?: string;
    redirectUri?: string;
    error?: string;
  };
  if (!res.ok || !payload.url) {
    throw new Error(
      payload.error || '暂时无法发起 OneDrive 授权，请检查服务端环境变量配置。',
    );
  }
  return { url: payload.url, redirectUri: payload.redirectUri ?? '' };
}

export async function uploadOneDriveBackup(
  sessionToken: string | null,
  backup: LocalArchiveBackup,
): Promise<{ ok: boolean; syncedAt: number; size: number; fileName: string }> {
  const res = await fetch('/api/onedrive/backup', {
    method: 'POST',
    credentials: 'include',
    headers: buildOneDriveHeaders(sessionToken, true),
    body: JSON.stringify({ backup }),
  });
  const payload = (await res.json()) as {
    ok?: boolean;
    syncedAt?: number;
    size?: number;
    fileName?: string;
    error?: string;
  };
  if (!res.ok || !payload.ok) {
    const err = new Error(payload.error || '上传 OneDrive 备份失败');
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return {
    ok: true,
    syncedAt: payload.syncedAt ?? Date.now(),
    size: payload.size ?? 0,
    fileName: payload.fileName ?? 'diamond-baseball-club-backup.json',
  };
}

export async function downloadOneDriveBackup(
  sessionToken: string | null,
): Promise<{
  exists: boolean;
  lastModifiedDateTime?: string | null;
  size?: number;
  backup?: Partial<LocalArchiveBackup>;
}> {
  const res = await fetch('/api/onedrive/backup', {
    credentials: 'include',
    headers: buildOneDriveHeaders(sessionToken),
  });
  const payload = (await res.json()) as {
    exists?: boolean;
    lastModifiedDateTime?: string | null;
    size?: number;
    backup?: Partial<LocalArchiveBackup>;
    error?: string;
  };
  if (!res.ok) {
    const err = new Error(payload.error || '从 OneDrive 读取备份失败');
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return {
    exists: Boolean(payload.exists),
    lastModifiedDateTime: payload.lastModifiedDateTime,
    size: payload.size,
    backup: payload.backup,
  };
}

export async function disconnectOneDrive(
  sessionToken: string | null,
): Promise<void> {
  await fetch('/api/onedrive/disconnect', {
    method: 'POST',
    credentials: 'include',
    headers: buildOneDriveHeaders(sessionToken),
  });
}
