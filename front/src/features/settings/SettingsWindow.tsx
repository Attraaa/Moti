import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { Bell, Check, Database, Keyboard, Palette, PersonStanding, Trash2, X } from 'lucide-react';
import ModalFrame from '../../components/dialog/ModalFrame';
import { useDialog } from '../../components/dialog/useDialog';
import { readPreference, writePreference } from '../../utils/localPreferences';
import KeyboardSettings from '../keyboard/KeyboardSettings';
import { NOTIFICATION_SETTING_KEYS, NOTIFICATION_SETTINGS_CHANGED, readNotificationPreferences } from '../notifications/preferences';
import { ALERT_SCORE, ALERT_SECONDS } from '../notifications/activityPolicy';
import { notificationDeliveryMessage, subscribeNotificationDelivery } from '../notifications/delivery';
import { BASE_CVA } from '../posture/modes/turtle';
import { deleteAllRecords } from '../records/deletion';
import { BUTTON_DANGER, Segmented, SettingRow, SettingsGroup, Slider, Stepper, Switch } from './parts';
import { BASE_CVA_CHANGED, readBaseCva } from './preferences';
import { SettingsWindowContext, useOpenSettings, type SettingsSection } from './settingsWindowContext';
import './settingsWindow.css';

type Theme = 'light' | 'dark';
// Each tile always shows its own theme, so it carries that theme's colours instead of the current tokens.
const THEMES: Record<Theme, { name: string; page: string; line: string; ink: string; bar: string; barInk: string }> = {
  light: { name: '라이트', page: '#ffffff', line: '#e2e2e2', ink: '#1d1c1d', bar: '#f5faf7', barInk: '#1d1c1d' },
  dark: { name: '다크', page: '#1a1d21', line: '#35373b', ink: '#d1d2d3', bar: '#16191c', barInk: '#ffffff' },
};
const SOUNDS = [{ id: 'soft', name: '끄기' }, { id: 'normal', name: '켜기' }];
const SECTIONS: { id: SettingsSection; name: string; icon: ReactNode }[] = [
  { id: 'theme', name: '화면 테마', icon: <Palette size={16} /> },
  { id: 'alerts', name: '알림', icon: <Bell size={16} /> },
  { id: 'posture', name: '상체 측정', icon: <PersonStanding size={16} /> },
  { id: 'data', name: '데이터 관리', icon: <Database size={16} /> },
  { id: 'keyboard', name: '키보드 · 승인 앱', icon: <Keyboard size={16} /> },
];

/** One mode's alert rule as a sentence: "상체 [70점] 이하 [3초] 유지 시". Stored under `postureAI.<key>`. */
function AlertRule({ name, score, seconds, onScore, onSeconds }: {
  name: string; score: number; seconds: number; onScore: (value: number) => void; onSeconds: (value: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm">
      <span className="w-12 shrink-0 font-bold text-heading">{name}</span>
      <Stepper label={`${name} 알림 점수`} value={score} steps={ALERT_SCORE.steps} unit="점" onChange={onScore} />
      <span className="text-muted">이하</span>
      <Stepper label={`${name} 알림 시간`} value={seconds} steps={ALERT_SECONDS.steps} unit="초" onChange={onSeconds} />
      <span className="text-muted">유지 시</span>
    </div>
  );
}

/** A small picture of the app in one theme (sidebar, header, two blocks); the whole tile is the button. */
function ThemeTile({ theme, selected, onSelect }: { theme: Theme; selected: boolean; onSelect: (theme: Theme) => void }) {
  const look = THEMES[theme];
  return (
    <button type="button" aria-pressed={selected} aria-label={`${look.name} 테마`} onClick={() => onSelect(theme)}
      className={`flex w-full max-w-[200px] cursor-pointer flex-col gap-2 rounded-lg border p-2 text-left ${selected ? 'border-primary ring-2 ring-primary' : 'border-border hover:bg-nav-active'}`}>
      <span aria-hidden="true" className="flex h-24 w-full overflow-hidden rounded-md" style={{ background: look.page, boxShadow: `inset 0 0 0 1px ${look.line}` }}>
        <span className="flex w-1/4 flex-col gap-1 p-1.5" style={{ background: look.bar, boxShadow: `inset -1px 0 0 ${look.line}` }}>
          <span className="h-1 w-3/4 rounded-full opacity-70" style={{ background: look.barInk }} />
          <span className="mt-1 h-1 rounded-full bg-mode-upper" />
          <span className="h-1 rounded-full bg-mode-keyboard" />
          <span className="h-1 rounded-full opacity-25" style={{ background: look.barInk }} />
        </span>
        <span className="flex flex-1 flex-col gap-1.5 p-1.5">
          <span className="h-1.5 w-1/2 rounded-full" style={{ background: look.ink }} />
          <span className="h-px w-full" style={{ background: look.line }} />
          <span className="flex flex-1 gap-1.5">
            <span className="flex-1 rounded" style={{ boxShadow: `inset 0 0 0 1px ${look.line}` }} />
            <span className="w-1/3 rounded" style={{ boxShadow: `inset 0 0 0 1px ${look.line}` }} />
          </span>
        </span>
      </span>
      <span className="flex items-center justify-between px-1 text-sm font-bold text-heading">
        {look.name}
        <span className={`flex h-5 w-5 items-center justify-center rounded-full ${selected ? 'bg-primary text-on-primary' : 'border border-border-strong'}`}>
          {selected && <Check size={12} strokeWidth={3} />}
        </span>
      </span>
    </button>
  );
}

/** 환경설정 itself (exported for the UI tests); the provider below opens and closes it. */
export function SettingsWindow({ section, onSection, onClose }: { section: SettingsSection; onSection: (section: SettingsSection) => void; onClose: () => void }) {
  const titleId = useId();
  const { notify, confirm } = useDialog();
  const [clearing, setClearing] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => readNotificationPreferences().enabled);
  const deliveryStatus = useSyncExternalStore(subscribeNotificationDelivery, notificationDeliveryMessage, notificationDeliveryMessage);
  const [darkMode, setDarkMode] = useState(() => readPreference('postureAI.theme') === 'dark');
  const [settingsError, setSettingsError] = useState('');
  const [alertStrength, setAlertStrength] = useState(() => readNotificationPreferences().silent ? 'soft' : 'normal');
  const [scoreThreshold, setScoreThreshold] = useState(() => readNotificationPreferences().scoreThreshold);
  const [postureSeconds, setPostureSeconds] = useState(() => readNotificationPreferences().postureSeconds);
  const [keyboardThreshold, setKeyboardThreshold] = useState(() => readNotificationPreferences().keyboardThreshold);
  const [keyboardSeconds, setKeyboardSeconds] = useState(() => readNotificationPreferences().keyboardSeconds);
  const [baseCva, setBaseCva] = useState(() => readBaseCva());

  const keep = (key: string, value: string, commit: () => void) => {
    if (!writePreference(`postureAI.${key}`, value)) {
      setSettingsError('설정을 저장하지 못했어요. 이 앱의 저장 공간을 확인한 뒤 다시 시도해 주세요.');
      return;
    }
    setSettingsError('');
    commit();
    if (NOTIFICATION_SETTING_KEYS.includes(key)) window.dispatchEvent(new Event(NOTIFICATION_SETTINGS_CHANGED));
  };
  const handleTheme = (theme: Theme) => keep('theme', theme, () => {
    setDarkMode(theme === 'dark');
    document.documentElement.classList.toggle('dark-theme', theme === 'dark');
  });

  const handleClearStatistics = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      const confirmed = await confirm({
        title: '데이터 삭제',
        message: '저장된 통계와 학습이력을 모두 삭제할까요? 삭제한 기록은 복구할 수 없어요.\n삭제되면 진행 중인 상체·안구와 키보드 측정이 종료돼요.',
        tone: 'danger', confirmLabel: '삭제하기', cancelLabel: '유지하기',
      });
      if (!confirmed) return;
      await deleteAllRecords();
      await notify({ title: '삭제 완료', message: '통계와 학습이력을 모두 삭제했습니다.', tone: 'success' });
    } catch (error) {
      await notify({ title: '삭제 결과', message: error instanceof Error ? error.message : '기록 삭제에 실패했습니다.', tone: 'warning' });
    } finally { setClearing(false); }
  };

  const content: Record<SettingsSection, ReactNode> = {
    theme: <SettingsGroup>
      <div role="group" aria-label="테마" className="grid grid-cols-2 gap-3 sm:flex">
        <ThemeTile theme="light" selected={!darkMode} onSelect={handleTheme} />
        <ThemeTile theme="dark" selected={darkMode} onSelect={handleTheme} />
      </div>
    </SettingsGroup>,
    alerts: <>
      <SettingsGroup>
        <SettingRow title="알림 켜기">
          <Switch label="알림 켜기" checked={notificationsEnabled}
            onChange={on => keep('notifications', on ? 'on' : 'off', () => setNotificationsEnabled(on))} />
        </SettingRow>
      </SettingsGroup>
      <SettingsGroup title="알림 기준">
        <AlertRule name="상체" score={scoreThreshold} seconds={postureSeconds}
          onScore={value => keep('scoreThreshold', String(value), () => setScoreThreshold(value))}
          onSeconds={value => keep('alertSeconds', String(value), () => setPostureSeconds(value))} />
        <AlertRule name="키보드" score={keyboardThreshold} seconds={keyboardSeconds}
          onScore={value => keep('keyboardThreshold', String(value), () => setKeyboardThreshold(value))}
          onSeconds={value => keep('keyboardAlertSeconds', String(value), () => setKeyboardSeconds(value))} />
      </SettingsGroup>
      <SettingsGroup>
        <SettingRow title="알림 소리">
          <Segmented label="알림 소리" options={SOUNDS} value={alertStrength}
            onChange={value => keep('alertStrength', value, () => setAlertStrength(value))} />
        </SettingRow>
        {window.motiNotifications && deliveryStatus && <p role="status" className="text-xs text-muted">{deliveryStatus}</p>}
      </SettingsGroup>
    </>,
    posture: <SettingsGroup>
      <Slider id="settings-base-cva" label="기준 CVA" valueText={`${baseCva}°`} min={BASE_CVA.min} max={BASE_CVA.max}
        minLabel={`${BASE_CVA.min}°`} maxLabel={`${BASE_CVA.max}°`} value={baseCva}
        onChange={value => keep('baseCva', String(value), () => { setBaseCva(value); window.dispatchEvent(new Event(BASE_CVA_CHANGED)); })} />
    </SettingsGroup>,
    data: <SettingsGroup>
      <dl className="space-y-2 text-sm">
        <div className="flex gap-3">
          <dt className="w-14 shrink-0 font-bold text-heading">지워져요</dt>
          <dd className="text-muted">이 PC에 저장된 상체·키보드·안구 통계와 학습이력</dd>
        </div>
        <div className="flex gap-3">
          <dt className="w-14 shrink-0 font-bold text-heading">남아요</dt>
          <dd className="text-muted">환경설정과 승인 앱 목록</dd>
        </div>
      </dl>
      <div>
        <button type="button" disabled={clearing} onClick={handleClearStatistics} className={BUTTON_DANGER}>
          <Trash2 aria-hidden="true" size={16} />통계 삭제
        </button>
      </div>
    </SettingsGroup>,
    keyboard: <KeyboardSettings />,
  };
  const current = SECTIONS.find(item => item.id === section) ?? SECTIONS[0];

  return (
    <ModalFrame aria-labelledby={titleId} onDismiss={onClose} className="settings-window">
      <header className="modal-head">
        <h2 id={titleId}>환경설정</h2>
        <button type="button" onClick={onClose} aria-label="환경설정 닫기" title="닫기" className="ui-btn is-ghost is-icon"><X size={18} /></button>
      </header>
      <nav aria-label="설정 목록" className="settings-nav">
        {SECTIONS.map(item => (
          <button key={item.id} type="button" aria-current={item.id === current.id ? 'true' : undefined} onClick={() => onSection(item.id)}>
            {item.icon}{item.name}
          </button>
        ))}
      </nav>
      <section aria-label={current.name} className="settings-content">
        <h3>{current.name}</h3>
        {settingsError && <p role="alert" className="text-sm text-danger-text">{settingsError}</p>}
        {content[current.id]}
      </section>
    </ModalFrame>
  );
}

/** 환경설정 opens over the current page from the sidebar (2026-12-01 decision) and closes back to it. */
export default function SettingsWindowProvider({ children }: { children: ReactNode }) {
  const [section, setSection] = useState<SettingsSection | null>(null);
  // The window opens again on the group seen last.
  const last = useRef<SettingsSection>('theme');
  const open = useCallback((next?: SettingsSection) => {
    last.current = next ?? last.current;
    setSection(last.current);
  }, []);
  return <SettingsWindowContext.Provider value={open}>
    {children}
    {section && <SettingsWindow section={section} onSection={next => { last.current = next; setSection(next); }} onClose={() => setSection(null)} />}
  </SettingsWindowContext.Provider>;
}

/** The former settings page address opens the window over the home screen. */
export function SettingsRoute() {
  const open = useOpenSettings();
  useEffect(() => { open(); }, [open]);
  return <Navigate to="/dashboard" replace />;
}
