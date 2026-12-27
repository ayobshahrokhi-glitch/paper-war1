import React from 'react';
import {
  GameMode,
  GameSettings,
  iqName,
  SettingKey,
  SETTINGS_SCHEMA,
} from '../game/types';

interface SettingsModalProps {
  open: boolean;
  mode: GameMode;
  stage: number;
  gfx: number;
  mute: boolean;
  settings: GameSettings;
  onUpdate: (key: SettingKey, value: string | number, resetOnChange?: boolean) => void;
  onToggleMute: () => void;
  onResetDefaults: () => void;
  onResetWins: () => void;
  onOpenPrivacy?: () => void;
  onOpenTutorial?: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  mode,
  stage,
  gfx,
  mute,
  settings,
  onUpdate,
  onToggleMute,
  onResetDefaults,
  onResetWins,
  onOpenPrivacy,
  onOpenTutorial,
  onClose,
}) => {
  if (!open) return null;

  const getValue = (key: SettingKey): string | number => {
    if (key === 'mode') return mode;
    if (key === 'stage') return stage;
    if (key === 'gfx') return gfx;
    return settings[key] as string | number;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3"
      onClick={onClose}
    >
      <div
        className="max-h-[86vh] w-[min(92vw,460px)] overflow-auto rounded-xl border-2 border-[var(--ink)] bg-[var(--card)] p-3.5 text-[var(--ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-1.5 text-base font-bold">⚙️ تنظیمات</h3>
        <div className="divide-y divide-[var(--line)]">
          <div className="flex items-center justify-between gap-2 py-2 text-sm">
            <span>گرافیک ویژه</span>
            <button
              type="button"
              onClick={() => onUpdate('gfx', gfx ? 0 : 1)}
              className={`cursor-pointer rounded-lg border-2 border-[var(--ink)] px-3 py-1 text-xs font-bold transition active:scale-95 ${
                gfx ? 'bg-[var(--ink)] text-[var(--bg)]' : 'bg-[var(--card)] text-[var(--ink)]'
              }`}
            >
              {gfx ? 'گرافیک: ویژه' : 'گرافیک: ساده'}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2 py-2 text-sm">
            <span>صدا</span>
            <button
              type="button"
              onClick={onToggleMute}
              className={`cursor-pointer rounded-lg border-2 border-[var(--ink)] px-3 py-1 text-xs font-bold transition active:scale-95 ${
                !mute ? 'bg-[var(--ink)] text-[var(--bg)]' : 'bg-[var(--card)] text-[var(--ink)]'
              }`}
            >
              {mute ? '🔇 صدا خاموش' : '🔊 صدا روشن'}
            </button>
          </div>
          {SETTINGS_SCHEMA.filter((item) => item.key !== 'gfx').map((item) => {
            const val = getValue(item.key);
            return (
              <label
                key={item.key}
                className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 py-2 text-sm"
              >
                <span className="min-w-0 flex-1">{item.label}</span>

                {item.type === 'sel' && item.options && (
                  <select
                    value={String(val)}
                    onChange={(e) => {
                      const chosen = item.options?.find(([optVal]) => String(optVal) === e.target.value);
                      if (chosen) onUpdate(item.key, chosen[0], item.resetOnChange);
                    }}
                    className="rounded-md border border-[var(--line)] bg-[var(--bg)] px-2 py-1 text-sm text-[var(--ink)]"
                  >
                    {item.options.map(([optVal, optLabel]) => (
                      <option key={String(optVal)} value={String(optVal)}>
                        {optLabel}
                      </option>
                    ))}
                  </select>
                )}

                {item.type === 'chk' && (
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) => onUpdate(item.key, e.target.checked ? 1 : 0, item.resetOnChange)}
                    className="h-4 w-4 cursor-pointer accent-[var(--ink)]"
                  />
                )}

                {(item.type === 'num' || item.type === 'iq') && (
                  <div className="flex flex-1 basis-[170px] items-center gap-2">
                    <input
                      type="range"
                      min={item.type === 'iq' ? 0 : item.range?.[0] ?? 0}
                      max={item.type === 'iq' ? 100 : item.range?.[1] ?? 100}
                      step={item.type === 'iq' ? 5 : item.range?.[2] ?? 1}
                      value={Number(val)}
                      onChange={(e) => onUpdate(item.key, Number(e.target.value), item.resetOnChange)}
                      className="flex-1 cursor-pointer accent-[var(--ink)]"
                    />
                    <b className="min-w-[74px] text-left text-xs">
                      {item.type === 'iq'
                        ? `${iqName(Number(val))} (${val})`
                        : item.key === 'iconScale' || item.key === 'bgOpacity'
                          ? `${Math.round(Number(val) * 100)}%`
                          : val}
                    </b>
                  </div>
                )}
              </label>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={onResetDefaults}
            className="cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--card)] px-2.5 py-1.5 text-sm text-[var(--ink)]"
          >
            پیش‌فرض
          </button>
          <button
            type="button"
            onClick={onResetWins}
            className="cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--card)] px-2.5 py-1.5 text-sm text-[var(--ink)]"
          >
            صفر کردن امتیازها
          </button>
          {onOpenTutorial && (
            <button
              type="button"
              onClick={onOpenTutorial}
              className="cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--card)] px-2.5 py-1.5 text-sm text-[var(--ink)]"
            >
              راهنمای بازی
            </button>
          )}
          {onOpenPrivacy && (
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--card)] px-2.5 py-1.5 text-sm text-[var(--ink)]"
            >
              🔒 حریم خصوصی
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border-2 border-[var(--ink)] bg-[var(--ink)] px-3 py-1.5 text-sm font-bold text-[var(--bg)]"
          >
            بستن
          </button>
        </div>
      </div>
    </div>
  );
};
