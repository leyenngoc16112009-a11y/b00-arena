import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  CloudUpload,
  CloudDownload,
  Copy,
  Download,
  Upload,
  Sun,
  Moon,
  Loader2,
  RefreshCw,
  Link2,
  ClipboardPaste,
} from 'lucide-react';
import type { PersistentConfig } from '../types/b00';
import type { AppModuleId } from './HubDashboardWorkspace';
import {
  APPS_SCRIPT_CHUNK_SNIPPET,
  APPS_SCRIPT_ERROR_LOG_SNIPPET,
  isValidAppsScriptUrl,
  normalizeSyncAccount,
  normalizeSyncPin,
} from '../utils/appsScript';
import { NAV_AREAS } from '../data/navigation';
import {
  buildConfigShareUrl,
  driveFoldersToMultilineText,
  encodeConfigPackage,
  normalizeApiKey,
  normalizeDriveFoldersInput,
  readStoredApiKeys,
  type ApiKeyField,
} from '../utils/persistentConfig';
import { testGeminiKeys } from '../utils/geminiClient';
import { testYoutubeApiKey } from '../utils/youtubeHelper';

type KeySaveState = 'saved' | 'failed';

const KEY_SAVE_MESSAGES: Record<KeySaveState, string> = {
  saved: 'Đã lưu tự động',
  failed: 'Chưa lưu được: trình duyệt chặn hoặc đã đầy bộ nhớ cục bộ.',
};

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  config: PersistentConfig;
  theme: 'dark' | 'light';
  pwaUpdating?: boolean;
  onToggleTheme: () => void;
  onUpdateConfig: (next: PersistentConfig) => void;
  /** Ghi key vào localStorage ngay; trả về false nếu không ghi được. */
  onSaveApiKey: (field: ApiKeyField, value: string) => boolean;
  /** Gọi khi đã nhập xong key, để đồng bộ nền không đẩy key đang gõ dở. */
  onApiKeysEdited: () => void;
  examSyncStatus: React.ReactNode;
  onImportConfigPackage: (raw: string) => void;
  onForcePwaUpdate: () => Promise<void>;
  onExportBackup: (includeApiKeys: boolean) => void;
  onImportBackup: (file: File) => void;
  onNotify: (msg: string) => void;
}

async function copyTextSafe(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  config,
  theme,
  pwaUpdating = false,
  onToggleTheme,
  onUpdateConfig,
  onSaveApiKey,
  onApiKeysEdited,
  examSyncStatus,
  onImportConfigPackage,
  onForcePwaUpdate,
  onExportBackup,
  onImportBackup,
  onNotify,
}) => {
  const [dailyGoal, setDailyGoal] = useState(String(config.dailyGoal || 20));
  const [youtubeApiKey, setYoutubeApiKey] = useState(config.youtubeApiKey || '');
  const [ytTestBusy, setYtTestBusy] = useState(false);
  const [ytTestStatus, setYtTestStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [geminiApiKey, setGeminiApiKey] = useState(config.geminiApiKey || '');
  const [geminiTestBusy, setGeminiTestBusy] = useState(false);
  const [geminiTestStatus, setGeminiTestStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [keySaveStatus, setKeySaveStatus] = useState<Partial<Record<ApiKeyField, KeySaveState>>>(
    {}
  );
  const keysEditedRef = useRef(false);
  const [syncApiKeys, setSyncApiKeys] = useState(config.syncApiKeys !== false);
  const [appsScriptUrl, setAppsScriptUrl] = useState(config.appsScriptUrl || '');
  const [xpsMasterSheetUrl, setXpsMasterSheetUrl] = useState(
    config.xpsMasterSheetUrl || ''
  );
  const [driveFoldersText, setDriveFoldersText] = useState(() =>
    driveFoldersToMultilineText(config.driveFolders || [])
  );
  const [pkgInput, setPkgInput] = useState('');

  useEffect(() => {
    if (!open) return;
    const stored = readStoredApiKeys();
    setGeminiApiKey(stored.geminiApiKey);
    setYoutubeApiKey(stored.youtubeApiKey);
    setGeminiTestStatus(null);
    setYtTestStatus(null);
    setKeySaveStatus({});
    keysEditedRef.current = false;
  }, [open]);

  // Key đổi từ bên ngoài (Cloud Sync, Gói Cấu Hình). Key do chính ô này lưu thì giữ nguyên chữ đang gõ
  useEffect(() => {
    const next = config.geminiApiKey || '';
    setGeminiApiKey((prev) => (normalizeApiKey('geminiApiKey', prev) === next ? prev : next));
  }, [config.geminiApiKey]);
  useEffect(() => {
    const next = config.youtubeApiKey || '';
    setYoutubeApiKey((prev) => (normalizeApiKey('youtubeApiKey', prev) === next ? prev : next));
  }, [config.youtubeApiKey]);

  // Mỗi ô chỉ nạp lại khi đúng trường đó đổi, để đồng bộ nền không xóa phần đang nhập ở ô khác
  useEffect(() => {
    if (open) setDailyGoal(String(config.dailyGoal || 20));
  }, [open, config.dailyGoal]);
  useEffect(() => {
    if (open) setSyncApiKeys(config.syncApiKeys !== false);
  }, [open, config.syncApiKeys]);
  useEffect(() => {
    if (open) setAppsScriptUrl(config.appsScriptUrl || '');
  }, [open, config.appsScriptUrl]);
  useEffect(() => {
    if (open) setXpsMasterSheetUrl(config.xpsMasterSheetUrl || '');
  }, [open, config.xpsMasterSheetUrl]);
  useEffect(() => {
    if (open) setDriveFoldersText(driveFoldersToMultilineText(config.driveFolders || []));
  }, [open, config.driveFolders]);

  if (!open) return null;

  const saveApiKey = (field: ApiKeyField, value: string) => {
    const ok = onSaveApiKey(field, value);
    setKeySaveStatus((prev) => ({ ...prev, [field]: ok ? 'saved' : 'failed' }));
  };

  const finishKeyEdit = () => {
    if (!keysEditedRef.current) return;
    keysEditedRef.current = false;
    onApiKeysEdited();
  };

  const handleKeyBlur = (field: ApiKeyField, value: string) => {
    if (!keysEditedRef.current) return;
    saveApiKey(field, value);
    finishKeyEdit();
  };

  const handleClose = () => {
    finishKeyEdit();
    onClose();
  };

  // Lưu ngay: key cũng được lưu ngay, nên lựa chọn không đồng bộ phải có hiệu lực trước đó
  const handleToggleSyncApiKeys = () => {
    const next = !syncApiKeys;
    setSyncApiKeys(next);
    onUpdateConfig({ ...config, syncApiKeys: next });
  };

  const buildDraftConfig = (): PersistentConfig | null => {
    const cleanedUrl = appsScriptUrl.trim();
    if (cleanedUrl && !isValidAppsScriptUrl(cleanedUrl)) {
      onNotify('URL Apps Script phải bắt đầu bằng https://script.google.com/...');
      return null;
    }
    const parsedGoal = Math.min(200, Math.max(1, parseInt(dailyGoal, 10) || 20));
    const parsedFolders = normalizeDriveFoldersInput(driveFoldersText);
    const nextYoutubeKey = normalizeApiKey('youtubeApiKey', youtubeApiKey);
    const nextGeminiKey = normalizeApiKey('geminiApiKey', geminiApiKey);
    const apiKeyStamps = { ...config.apiKeyStamps };
    if (nextYoutubeKey !== (config.youtubeApiKey || '')) apiKeyStamps.youtubeApiKey = Date.now();
    if (nextGeminiKey !== (config.geminiApiKey || '')) apiKeyStamps.geminiApiKey = Date.now();
    return {
      ...config,
      youtubeApiKey: nextYoutubeKey,
      geminiApiKey: nextGeminiKey,
      syncApiKeys,
      apiKeyStamps,
      dailyGoal: parsedGoal,
      appsScriptUrl: cleanedUrl,
      xpsMasterSheetUrl: xpsMasterSheetUrl.trim().slice(0, 400),
      driveFolders: parsedFolders,
    };
  };

  const handleTestYoutubeKey = async () => {
    saveApiKey('youtubeApiKey', youtubeApiKey);
    finishKeyEdit();
    setYtTestBusy(true);
    setYtTestStatus(null);
    try {
      await testYoutubeApiKey(youtubeApiKey);
      setYtTestStatus({
        ok: true,
        message: 'YouTube Data API v3 Key hợp lệ và sẵn sàng tìm video trực quan!',
      });
      onNotify('✅ YouTube Data API v3 Key hoạt động tốt!');
    } catch (err: unknown) {
      setYtTestStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Không kiểm tra được YouTube Key.',
      });
    } finally {
      setYtTestBusy(false);
    }
  };

  const handleTestGeminiKey = async () => {
    saveApiKey('geminiApiKey', geminiApiKey);
    finishKeyEdit();
    setGeminiTestBusy(true);
    setGeminiTestStatus(null);
    try {
      const model = await testGeminiKeys(geminiApiKey);
      setGeminiTestStatus({ ok: true, message: `Key hoạt động (${model}), dùng được ngay.` });
    } catch (err: unknown) {
      setGeminiTestStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Không kiểm tra được Gemini Key.',
      });
    } finally {
      setGeminiTestBusy(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveApiKey('geminiApiKey', geminiApiKey);
    saveApiKey('youtubeApiKey', youtubeApiKey);
    const draft = buildDraftConfig();
    if (!draft) return;
    onUpdateConfig(draft);
    onNotify('Đã lưu cấu hình vĩnh viễn vào b00_persistent_config_v1.');
    onClose();
  };

  const handleCopyConfigPackage = async () => {
    const draft = buildDraftConfig();
    if (!draft) return;
    onUpdateConfig(draft);
    const pkg = encodeConfigPackage(draft);
    await copyTextSafe(pkg);
    onNotify('Đã sao chép Gói Cấu Hình (B00_CFG::...) vào clipboard.');
  };

  const handleCopyShareUrl = async () => {
    const draft = buildDraftConfig();
    if (!draft) return;
    onUpdateConfig(draft);
    const url = buildConfigShareUrl(draft);
    await copyTextSafe(url);
    onNotify('Đã sao chép Link Nạp Cấu Hình 1 Chạm (?cfg=...) vào clipboard.');
  };

  const handleImportPackageClick = async () => {
    let raw = pkgInput.trim();
    if (!raw && navigator.clipboard?.readText) {
      try {
        raw = (await navigator.clipboard.readText()).trim();
      } catch {
        // Clipboard permission unavailable
      }
    }
    if (!raw) {
      onNotify('Hãy dán chuỗi B00_CFG::... hoặc link ?cfg=... vào ô trước khi nạp.');
      return;
    }
    onImportConfigPackage(raw);
    setPkgInput('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Cài đặt và cấu hình B00 Arena"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pwaUpdating) handleClose();
      }}
    >
      <div className="nb-card bg-canvas max-w-xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-line bg-sunken flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base">
            Cài đặt &amp; Key (<mark className="mark-yellow">b00_persistent_config_v1</mark>)
          </h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={pwaUpdating}
            aria-label="Đóng cài đặt"
            className="nb-btn nb-btn-soft p-2 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* 1. Exam Dates & Daily Goal */}
          <div className="p-4 rounded-2xl bg-surface border border-line space-y-3">
            <div className="font-bold text-primary-ink">
              1. Mục tiêu hằng ngày
            </div>
            <p className="text-ink-muted">
              Ngày thi được thêm, sửa, xóa ở mục Lịch thi trên trang Hôm nay.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-2xs font-semibold text-ink-muted mb-1">
                  Mục tiêu câu/ngày
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={dailyGoal}
                  onChange={(e) => setDailyGoal(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl surface-soft border border-line font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {/* 2. Gemini & YouTube key + Apps Script URL + Drive Folders */}
          <div className="p-4 rounded-2xl bg-surface border border-line space-y-3">
            <div className="font-bold text-primary-ink">
              2. Kết nối Gemini AI, Google Apps Script &amp; Thư mục Drive
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-gemini-key"
                className="block text-2xs text-ink font-semibold"
              >
                Gemini API Key (dùng cho mọi tính năng AI trong app):
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="settings-gemini-key"
                  type="password"
                  autoComplete="off"
                  value={geminiApiKey}
                  onChange={(e) => {
                    setGeminiApiKey(e.target.value);
                    setGeminiTestStatus(null);
                    keysEditedRef.current = true;
                    saveApiKey('geminiApiKey', e.target.value);
                  }}
                  onBlur={(e) => handleKeyBlur('geminiApiKey', e.target.value)}
                  placeholder="Dán key; nhiều key cách nhau bằng dấu phẩy"
                  className="flex-1 min-h-[44px] px-3 py-2 rounded-xl surface-soft border border-line font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={geminiTestBusy}
                  onClick={() => void handleTestGeminiKey()}
                  className="nb-btn nb-btn-yellow px-3 py-2 shrink-0 disabled:opacity-60"
                >
                  {geminiTestBusy && <Loader2 className="w-3.5 h-3.5 animate-spin text-ink" />}
                  <span>Kiểm tra Key</span>
                </button>
              </div>
              {keySaveStatus.geminiApiKey && (
                <p
                  role="status"
                  className={`text-2xs font-semibold ${
                    keySaveStatus.geminiApiKey === 'saved' ? 'text-success-ink' : 'text-danger-ink'
                  }`}
                >
                  {KEY_SAVE_MESSAGES[keySaveStatus.geminiApiKey]}
                </p>
              )}
              <p className="text-2xs text-ink-muted">
                Trình duyệt gọi thẳng Google bằng key này. Lấy key miễn phí tại{' '}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="underline text-primary-ink"
                >
                  Google AI Studio
                </a>
                .
              </p>
              {geminiTestStatus && (
                <div
                  role="status"
                  className={`break-words text-2xs font-semibold px-3 py-2 rounded-xl border ${
                    geminiTestStatus.ok
                      ? 'bg-success-soft border-success text-success-ink'
                      : 'nb-trap-box text-danger-ink'
                  }`}
                >
                  {geminiTestStatus.message}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-2xs text-ink font-semibold">
                YouTube Data API v3 Key (Tìm video trực quan 3D/Thí nghiệm &amp; lấy mô tả cho AI tóm tắt):
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  autoComplete="off"
                  value={youtubeApiKey}
                  onChange={(e) => {
                    setYoutubeApiKey(e.target.value);
                    setYtTestStatus(null);
                    keysEditedRef.current = true;
                    saveApiKey('youtubeApiKey', e.target.value);
                  }}
                  onBlur={(e) => handleKeyBlur('youtubeApiKey', e.target.value)}
                  placeholder="AIzaSy... (Lưu chung vào b00_persistent_config_v1 & gói B00_CFG::)"
                  className="flex-1 px-3 py-2 rounded-xl surface-soft border border-line font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={ytTestBusy}
                  onClick={() => void handleTestYoutubeKey()}
                  className="nb-btn nb-btn-yellow px-3 py-2 shrink-0 disabled:opacity-60"
                >
                  {ytTestBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-ink" />
                  ) : null}
                  <span>Kiểm tra Key</span>
                </button>
              </div>
              {keySaveStatus.youtubeApiKey && (
                <p
                  role="status"
                  className={`text-2xs font-semibold ${
                    keySaveStatus.youtubeApiKey === 'saved' ? 'text-success-ink' : 'text-danger-ink'
                  }`}
                >
                  {KEY_SAVE_MESSAGES[keySaveStatus.youtubeApiKey]}
                </p>
              )}
              {ytTestStatus && (
                <div
                  role="status"
                  className={`break-words text-2xs font-semibold px-3 py-2 rounded-xl border ${
                    ytTestStatus.ok
                      ? 'bg-success-soft border-success text-success-ink'
                      : 'nb-trap-box text-danger-ink'
                  }`}
                >
                  {ytTestStatus.ok ? '✅ ' : '⚠️ '}
                  {ytTestStatus.message}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <button
                type="button"
                role="switch"
                aria-checked={syncApiKeys}
                aria-describedby="settings-sync-keys-hint"
                onClick={handleToggleSyncApiKeys}
                className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left text-xs font-semibold cursor-pointer"
              >
                <span>Đồng bộ API Key qua Apps Script cá nhân</span>
                <span
                  aria-hidden="true"
                  className={`shrink-0 w-11 h-6 rounded-full border p-0.5 transition-colors ${
                    syncApiKeys ? 'bg-primary border-primary' : 'bg-sunken border-line-strong'
                  }`}
                >
                  <span
                    className={`block w-[18px] h-[18px] rounded-full transition-transform ${
                      syncApiKeys ? 'translate-x-5 bg-white' : 'bg-ink-muted'
                    }`}
                  />
                </span>
              </button>
              <p id="settings-sync-keys-hint" className="text-2xs text-ink-muted leading-relaxed">
                {syncApiKeys
                  ? 'Hai key đi kèm Cloud Sync, Mã Đồng Bộ Nhanh, Gói Cấu Hình, link ?cfg= và file sao lưu. Chỉ dùng các mã, link và file này cho máy của bạn; tắt trước khi chia sẻ.'
                  : 'Máy này không gửi key đi và không nhận key từ Cloud Sync hay file sao lưu. Key đã lưu trên Cloud trước đó vẫn còn trong Google Sheet của bạn.'}
              </p>
            </div>

            <div>
              <label className="block text-2xs text-ink mb-1 font-semibold">
                Google Apps Script Web App URL (/exec) cho B00_AppSync, Error_Log, Drive &amp; 2K9 XPS:
              </label>
              <input
                type="url"
                value={appsScriptUrl}
                onChange={(e) => setAppsScriptUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full px-3 py-2 rounded-xl surface-soft border border-line font-mono text-xs"
              />
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold">Đồng bộ bộ đề đã nạp</h3>
              {examSyncStatus}
              <button
                type="button"
                onClick={() => {
                  void copyTextSafe(APPS_SCRIPT_CHUNK_SNIPPET);
                  onNotify('Đã copy mã nâng cấp. Dán vào Apps Script và làm theo 3 bước ở đầu đoạn mã.');
                }}
                className="nb-btn nb-btn-soft min-h-[44px] px-3"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Copy mã nâng cấp Apps Script</span>
              </button>
              <p className="text-2xs text-ink-muted leading-relaxed">
                Chỉ cần nâng cấp khi dòng trạng thái báo Apps Script chưa lưu được đề thi.
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold">Ghi sổ lỗi vào sheet Error_Log</h3>
              <button
                type="button"
                onClick={() => {
                  void copyTextSafe(APPS_SCRIPT_ERROR_LOG_SNIPPET);
                  onNotify('Đã copy mã Error_Log. Dán vào Apps Script và làm theo 3 bước ở đầu đoạn mã.');
                }}
                className="nb-btn nb-btn-soft min-h-[44px] px-3"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Copy mã ghi Error_Log</span>
              </button>
              <p className="text-2xs text-ink-muted leading-relaxed">
                Cần cài khi sheet Error_Log chỉ có cột Timestamp, các cột còn lại trống.
              </p>
            </div>

            <div>
              <label className="block text-2xs text-ink mb-1 font-semibold">
                Link Sheet tổng 2K9 XPS (<code className="font-mono font-normal">xpsMasterSheetUrl</code>):
              </label>
              <input
                type="url"
                value={xpsMasterSheetUrl}
                onChange={(e) => setXpsMasterSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                className="w-full px-3 py-2 rounded-xl surface-soft border border-line font-mono text-xs"
              />
            </div>

            <div>
              <label className="block text-2xs text-ink mb-1 font-semibold">
                Danh sách Link / ID Thư mục Google Drive (mỗi dòng 1 thư mục, lưu chung trong b00_persistent_config_v1):
              </label>
              <textarea
                rows={3}
                value={driveFoldersText}
                onChange={(e) => setDriveFoldersText(e.target.value)}
                placeholder={'https://drive.google.com/drive/folders/1AbC...\n1XyZ...'}
                className="w-full px-3 py-2 rounded-xl surface-soft border border-line font-mono text-2xs leading-relaxed resize-y"
              />
            </div>
          </div>

          {/* 3. Gói Cấu Hình 1 Chạm (B00_CFG:: & ?cfg=...) */}
          <div className="p-4 rounded-2xl bg-surface border border-line space-y-3">
            <div className="font-bold text-primary-ink">
              3. 📦 Gói Cấu Hình 1 Chạm (Chuyển nhanh giữa PC / iPad / iPhone)
            </div>
            <p className="text-2xs text-ink-muted leading-relaxed">
              Đóng gói toàn bộ <code className="font-mono">b00_persistent_config_v1</code> ({syncApiKeys ? 'Gemini & YouTube API Key, ' : ''}Apps Script URL, Link Sheet tổng 2K9 XPS, danh sách thư mục Drive, tài khoản đồng bộ &amp; mốc thi) thành mã <code className="font-mono">B00_CFG::...</code> hoặc link tự nhận diện <code className="font-mono">?cfg=...</code> trên chính domain hiện tại.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyConfigPackage}
                className="nb-btn nb-btn-primary px-3 py-2"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Sao chép Gói Cấu Hình</span>
              </button>
              <button
                type="button"
                onClick={handleCopyShareUrl}
                className="nb-btn nb-btn-soft px-3 py-2"
              >
                <Link2 className="w-3.5 h-3.5 text-primary-ink" />
                <span>Copy Link ?cfg=...</span>
              </button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={pkgInput}
                onChange={(e) => setPkgInput(e.target.value)}
                placeholder="Dán chuỗi B00_CFG::... hoặc link ?cfg=... (để trống sẽ tự đọc clipboard)"
                className="flex-1 px-3 py-2 rounded-xl surface-soft border border-line font-mono text-2xs"
              />
              <button
                type="button"
                onClick={handleImportPackageClick}
                className="nb-btn nb-btn-yellow px-3.5 py-2 shrink-0"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Nạp Gói Cấu Hình 1 Chạm</span>
              </button>
            </div>
          </div>

          {/* 4. Theme & JSON Backup */}
          <div className="p-4 rounded-2xl bg-surface border border-line space-y-3">
            <div className="font-bold text-primary-ink">
              4. Giao diện &amp; Sao lưu dữ liệu (.JSON)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleTheme}
                className="nb-btn nb-btn-soft px-3 py-2"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-warn-ink" />
                    <span>Chuyển Chế độ Sáng (Ivory)</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-primary-ink" />
                    <span>Chuyển Chế độ Tối (Night)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onExportBackup(syncApiKeys)}
                className="nb-btn nb-btn-soft px-3 py-2"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải Backup (.JSON)</span>
              </button>

              <label className="nb-btn nb-btn-soft px-3 py-2 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Khôi phục JSON</span>
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onImportBackup(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {/* 5. Cập nhật phiên bản mới (Xóa cache PWA an toàn, bảo toàn 100% localStorage) */}
          <div className="p-4 rounded-2xl border border-dashed border-warn bg-warn-soft space-y-2.5">
            <div className="font-bold text-warn-ink">
              5. Cập nhật ứng dụng PWA (Không mất dữ liệu)
            </div>
            <p className="text-2xs text-ink leading-relaxed">
              Tự động đồng bộ nền lên Apps Script (tối đa 2 giây nếu đã cấu hình), xóa bộ nhớ đệm Cache/Service Worker cũ và tải lại bản mới nhất mà <strong>giữ nguyên 100% localStorage &amp; b00_persistent_config_v1</strong>.
            </p>
            <button
              type="button"
              disabled={pwaUpdating}
              onClick={() => void onForcePwaUpdate()}
              className="nb-btn nb-btn-yellow w-full px-4 py-2.5 disabled:opacity-60"
            >
              {pwaUpdating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {pwaUpdating
                  ? 'Đang đồng bộ nền & xóa cache PWA...'
                  : 'Cập nhật phiên bản mới (Xóa cache PWA)'}
              </span>
            </button>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              disabled={pwaUpdating}
              className="nb-btn nb-btn-soft px-4 py-2 disabled:opacity-50"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={pwaUpdating}
              className="nb-btn nb-btn-primary px-5 py-2 disabled:opacity-50"
            >
              Lưu cấu hình
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface CloudSyncModalProps {
  open: boolean;
  onClose: () => void;
  config: PersistentConfig;
  syncBusy: boolean;
  syncError: string;
  examSyncStatus: React.ReactNode;
  onUpdateConfig: (next: PersistentConfig) => void;
  onSyncPush: () => Promise<void>;
  onSyncPull: () => Promise<void>;
  onCopyInstantCode: () => void;
  onApplyInstantCode: (code: string) => void;
  onNotify: (msg: string) => void;
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  open,
  onClose,
  config,
  syncBusy,
  syncError,
  examSyncStatus,
  onUpdateConfig,
  onSyncPush,
  onSyncPull,
  onCopyInstantCode,
  onApplyInstantCode,
  onNotify,
}) => {
  const [user, setUser] = useState(config.syncUser || '');
  const [pin, setPin] = useState(config.syncPin || '');
  const [instantCode, setInstantCode] = useState('');

  useEffect(() => {
    if (!open) return;
    setUser(config.syncUser || '');
    setPin(config.syncPin || '');
    // Không theo cả `config`: đồng bộ nền đổi lastSyncAt sẽ xóa PIN đang gõ dở
  }, [open, config.syncUser, config.syncPin]);

  if (!open) return null;

  const unsaved =
    normalizeSyncAccount(user) !== config.syncUser || normalizeSyncPin(pin) !== config.syncPin;

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const u = normalizeSyncAccount(user);
    const p = normalizeSyncPin(pin);
    if (!u || p.length < 4) {
      onNotify('Nhập tên tài khoản và mã PIN từ 4–8 ký tự nhé.');
      return;
    }
    onUpdateConfig({ ...config, syncUser: u, syncPin: p });
    onNotify(`Đã lưu thông tin đồng bộ @${u} cho B00_AppSync.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Đồng bộ xuyên thiết bị B00_AppSync"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nb-card bg-canvas max-w-lg w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-line bg-sunken flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base">
              Đồng bộ (<mark className="mark-yellow">B00_AppSync</mark>)
            </h2>
            <p className="text-2xs text-ink-muted">
              Đồng bộ xuyên thiết bị qua Google Sheet B00_AppSync hoặc Mã Đồng Bộ Nhanh
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng đồng bộ"
            className="nb-btn nb-btn-soft p-2"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="p-3.5 rounded-2xl bg-primary-soft border border-line space-y-1">
            <div className="font-bold text-primary-ink flex justify-between">
              <span>
                {config.appsScriptUrl
                  ? 'Đã gắn Apps Script URL'
                  : 'Chưa gắn Apps Script URL (vào ⚙️ Cài đặt & Key)'}
              </span>
              {config.lastSyncAt && (
                <span className="font-mono text-2xs">{config.lastSyncAt}</span>
              )}
            </div>
            <div className="text-2xs text-ink-muted">
              Khóa đồng bộ: <span className="font-mono font-semibold">B00_AppSync</span> · Đồng bộ trang đang đọc, đánh dấu, highlight, thư mục Drive, công thức ghim, thẻ Anki, Error_Log, bộ đề đã nạp kèm ảnh, lịch sử làm bài và Knowledge Pack. File PDF chỉ nằm trên từng máy.
            </div>
          </div>

          {examSyncStatus}

          {syncError && (
            <div role="alert" className="p-3.5 rounded-lg bg-danger-soft border border-danger text-danger-ink">
              <span className="font-bold">Lần đồng bộ gần nhất bị lỗi:</span> {syncError}
            </div>
          )}

          <form
            onSubmit={handleSaveAccount}
            className="p-4 rounded-2xl bg-surface border border-line space-y-3"
          >
            <div className="font-bold text-primary-ink">
              1. Tài khoản CloudSync (B00_AppSync)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="Tài khoản (vd: ngoc-b00)"
                className="sm:col-span-2 px-3 py-2 rounded-xl surface-soft border border-line text-xs font-semibold"
              />
              <input
                type="password"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="PIN 4–8 số"
                className="px-3 py-2 rounded-xl surface-soft border border-line font-mono text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="nb-btn nb-btn-primary px-3.5 py-2"
              >
                Lưu tài khoản
              </button>
              <button
                type="button"
                disabled={syncBusy || unsaved}
                onClick={onSyncPush}
                className="nb-btn nb-btn-soft px-3 py-2 disabled:opacity-50"
              >
                {syncBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5 text-primary-ink" />
                )}
                <span>Đồng bộ ngay</span>
              </button>
              <button
                type="button"
                disabled={syncBusy || unsaved}
                onClick={onSyncPull}
                className="nb-btn nb-btn-soft px-3 py-2 disabled:opacity-50"
              >
                <CloudDownload className="w-3.5 h-3.5 text-primary-ink" />
                <span>Nạp lại từ Cloud</span>
              </button>
            </div>
            {unsaved && (
              <p role="status" className="text-warn-ink">
                Tài khoản hoặc PIN vừa sửa chưa được lưu. Bấm Lưu tài khoản trước khi đồng bộ.
              </p>
            )}
          </form>

          <div className="p-4 rounded-2xl bg-surface border border-line space-y-2.5">
            <div className="font-bold text-primary-ink">
              2. Mã Đồng Bộ Nhanh (Không cần Server)
            </div>
            <button
              type="button"
              onClick={onCopyInstantCode}
              className="nb-btn nb-btn-soft px-3.5 py-2"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Mã Đồng Bộ (B00SYNC_...)</span>
            </button>
            <div className="flex gap-2">
              <input
                type="text"
                value={instantCode}
                onChange={(e) => setInstantCode(e.target.value)}
                placeholder="Dán mã B00SYNC_... từ thiết bị khác"
                className="flex-1 px-3 py-2 rounded-xl surface-soft border border-line font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  onApplyInstantCode(instantCode);
                  setInstantCode('');
                }}
                className="nb-btn nb-btn-primary px-3.5 py-2 shrink-0"
              >
                Nạp mã
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface MobileFullMenuProps {
  open: boolean;
  onClose: () => void;
  activeTab: AppModuleId;
  badges: Partial<Record<AppModuleId, number>>;
  onSelect: (id: AppModuleId) => void;
  onOpenSync: () => void;
  onOpenSettings: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export const MobileFullMenuDrawer: React.FC<MobileFullMenuProps> = ({
  open,
  onClose,
  activeTab,
  badges,
  onSelect,
  onOpenSync,
  onOpenSettings,
  theme,
  onToggleTheme,
}) => {
  if (!open) return null;

  return (
    <div
      className="md:hidden fixed inset-0 z-50 flex items-end bg-scrim"
      role="dialog"
      aria-modal="true"
      aria-label="Tất cả mục trong B00 Arena"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-surface border-t border-line rounded-t-3xl w-full max-h-[85dvh] flex flex-col">
        <div className="pl-5 pr-3 py-2 border-b border-line flex items-center justify-between">
          <h2 className="font-semibold text-base">Tất cả mục</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu"
            className="rounded-lg text-ink-muted cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-5 pb-8">
          {NAV_AREAS.map((area) => (
            <section key={area.id} className="space-y-1.5">
              <h3 className="text-xs font-semibold text-ink-muted">{area.name}</h3>
              <div className="grid grid-cols-2 gap-2">
                {area.tabs.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        onSelect(tab.id);
                        onClose();
                      }}
                      aria-current={active ? 'page' : undefined}
                      className={`nb-btn px-3 text-sm !justify-between text-left ${
                        active ? 'nb-btn-yellow' : 'nb-btn-soft'
                      }`}
                    >
                      <span>{tab.name}</span>
                      {Boolean(badges[tab.id]) && (
                        <span className="font-mono text-2xs tabular-nums text-ink-muted">
                          {badges[tab.id]}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}

          <div className="pt-4 border-t border-line grid grid-cols-1 gap-2">
            <button type="button" onClick={onOpenSync} className="nb-btn nb-btn-soft text-sm">
              Quản lý đồng bộ
            </button>
            <button type="button" onClick={onOpenSettings} className="nb-btn nb-btn-soft text-sm">
              Cài đặt &amp; API Key
            </button>
            <button type="button" onClick={onToggleTheme} className="nb-btn nb-btn-soft text-sm">
              {theme === 'dark' ? 'Chuyển nền sáng' : 'Chuyển nền tối'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
