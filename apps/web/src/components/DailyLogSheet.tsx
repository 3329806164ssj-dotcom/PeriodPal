import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  BUILTIN_SYMPTOM_LABELS,
  CRAMP_LABELS,
  FLOW_LABELS,
  formatFullZhDate,
  MOOD_LABELS,
  sanitizeCustomSymptomName,
  SLEEP_QUALITY_LABELS,
  type BuiltinSymptom,
  type CrampSeverity,
  type DailyLog,
  type FlowLevel,
  type ISODateString,
  type MoodTag,
  type SleepQuality,
} from '@periodpal/core';
import { Button, ModalSheet } from './ui';

const FLOW_OPTIONS: FlowLevel[] = ['none', 'spotting', 'light', 'medium', 'heavy'];
const CRAMP_OPTIONS: CrampSeverity[] = [0, 1, 2, 3];
const BUILTIN_SYMPTOMS: BuiltinSymptom[] = ['backache', 'fatigue', 'headache'];
const MOOD_OPTIONS: MoodTag[] = ['calm', 'happy', 'sensitive', 'irritable', 'anxious', 'low'];
const SLEEP_QUALITY_OPTIONS: SleepQuality[] = [1, 2, 3, 4, 5];

export function DailyLogSheet({
  open,
  onClose,
  date,
  existingLog,
  customSymptomLibrary,
  onSave,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  date: ISODateString;
  existingLog: DailyLog | null;
  customSymptomLibrary: string[];
  onSave: (input: {
    date: ISODateString;
    flow: FlowLevel;
    cramps: CrampSeverity;
    symptoms: BuiltinSymptom[];
    customSymptoms: string[];
    moods: MoodTag[];
    sleepQuality: SleepQuality | null;
    sleepHours: number | null;
    note?: string;
  }) => Promise<void>;
  onDelete: (date: ISODateString) => Promise<void>;
}) {
  const [flow, setFlow] = useState<FlowLevel>('none');
  const [cramps, setCramps] = useState<CrampSeverity>(0);
  const [symptoms, setSymptoms] = useState<BuiltinSymptom[]>([]);
  const [customSymptoms, setCustomSymptoms] = useState<string[]>([]);
  const [newCustom, setNewCustom] = useState('');
  const [moods, setMoods] = useState<MoodTag[]>([]);
  const [sleepQuality, setSleepQuality] = useState<SleepQuality | null>(null);
  const [sleepHours, setSleepHours] = useState<string>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFlow(existingLog?.flow ?? 'none');
    setCramps(existingLog?.cramps ?? 0);
    setSymptoms(existingLog?.symptoms ?? []);
    setCustomSymptoms(existingLog?.customSymptoms ?? []);
    setMoods(existingLog?.moods ?? []);
    setSleepQuality(existingLog?.sleepQuality ?? null);
    setSleepHours(existingLog?.sleepHours !== null && existingLog?.sleepHours !== undefined ? String(existingLog.sleepHours) : '');
    setNote(existingLog?.note ?? '');
    setNewCustom('');
    setError(null);
  }, [open, date, existingLog]);

  const toggleSymptom = (s: BuiltinSymptom) => {
    setSymptoms((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  const toggleMood = (m: MoodTag) => {
    setMoods((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const toggleCustom = (tag: string) => {
    setCustomSymptoms((prev) =>
      prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag],
    );
  };

  const handleAddCustom = () => {
    const clean = sanitizeCustomSymptomName(newCustom);
    if (!clean) return;
    if (!customSymptoms.includes(clean)) {
      setCustomSymptoms((prev) => [...prev, clean].slice(0, 20));
    }
    setNewCustom('');
  };

  const allLibraryTags = Array.from(new Set([...customSymptomLibrary, ...customSymptoms]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const parsedHours = sleepHours.trim() === '' ? null : Number(sleepHours);
      await onSave({
        date,
        flow,
        cramps,
        symptoms,
        customSymptoms,
        moods,
        sleepQuality,
        sleepHours: parsedHours,
        note,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!existingLog) return;
    setSaving(true);
    try {
      await onDelete(date);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="身体与症状记录"
      subtitle={formatFullZhDate(date)}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Flow */}
        <div>
          <div className="text-[13px] font-medium text-[#2F2A2C] mb-2">经血量</div>
          <div className="grid grid-cols-5 gap-1.5">
            {FLOW_OPTIONS.map((level) => {
              const active = flow === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setFlow(level)}
                  className={`py-2.5 px-1 rounded-2xl text-[13px] font-medium border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#D9788D] text-white border-[#D9788D] shadow-sm'
                      : 'bg-white text-[#685F63] border-[#E8DFDA] hover:bg-[#FBECEF]/60'
                  }`}
                >
                  {FLOW_LABELS[level]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Cramps */}
        <div>
          <div className="text-[13px] font-medium text-[#2F2A2C] mb-2">痛经程度</div>
          <div className="grid grid-cols-4 gap-2">
            {CRAMP_OPTIONS.map((level) => {
              const active = cramps === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setCramps(level)}
                  className={`py-2.5 rounded-2xl text-[13px] font-medium border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#8F7EC0] text-white border-[#8F7EC0] shadow-sm'
                      : 'bg-white text-[#685F63] border-[#E8DFDA] hover:bg-[#F2EEF9]/70'
                  }`}
                >
                  {CRAMP_LABELS[level]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Core physical symptoms */}
        <div>
          <div className="text-[13px] font-medium text-[#2F2A2C] mb-2">身体症状（可多选）</div>
          <div className="flex flex-wrap gap-2">
            {BUILTIN_SYMPTOMS.map((sym) => {
              const active = symptoms.includes(sym);
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => toggleSymptom(sym)}
                  className={`px-4 py-2 rounded-full text-[13.5px] font-medium border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#FBECEF] text-[#B24F68] border-[#E6B3C2]'
                      : 'bg-white text-[#685F63] border-[#E8DFDA] hover:bg-[#FCF9F6]'
                  }`}
                >
                  {BUILTIN_SYMPTOM_LABELS[sym]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mood */}
        <div>
          <div className="text-[13px] font-medium text-[#2F2A2C] mb-2">情绪变化（可多选）</div>
          <div className="flex flex-wrap gap-2">
            {MOOD_OPTIONS.map((m) => {
              const active = moods.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMood(m)}
                  className={`px-3.5 py-2 rounded-full text-[13px] font-medium border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#F2EEF9] text-[#5B4991] border-[#CFC3EC]'
                      : 'bg-white text-[#685F63] border-[#E8DFDA] hover:bg-[#FCF9F6]'
                  }`}
                >
                  {MOOD_LABELS[m]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sleep */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="text-[13px] font-medium text-[#2F2A2C] mb-2">睡眠质量</div>
            <div className="grid grid-cols-5 gap-1.5">
              {SLEEP_QUALITY_OPTIONS.map((q) => {
                const active = sleepQuality === q;
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setSleepQuality(active ? null : q)}
                    className={`py-2 rounded-xl text-[12px] font-medium border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#6F9C88] text-white border-[#6F9C88]'
                        : 'bg-white text-[#685F63] border-[#E8DFDA] hover:bg-[#EBF4F0]/60'
                    }`}
                  >
                    {SLEEP_QUALITY_LABELS[q]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-medium text-[#2F2A2C] mb-2">
              睡眠时长（小时，可选）
            </label>
            <input
              type="number"
              min="0"
              max="24"
              step="0.5"
              value={sleepHours}
              onChange={(e) => setSleepHours(e.target.value)}
              placeholder="例如 7.5"
              className="w-full rounded-2xl border border-[#DFD4CE] bg-white px-4 py-2 text-[14px] text-[#2F2A2C] tabular-nums focus:border-[#6F9C88] focus:outline-none focus:ring-2 focus:ring-[#EBF4F0]"
            />
          </div>
        </div>

        {/* Custom symptoms */}
        <div>
          <div className="text-[13px] font-medium text-[#2F2A2C] mb-2">自定义症状</div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newCustom}
              maxLength={20}
              onChange={(e) => setNewCustom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustom();
                }
              }}
              placeholder="例如：乳房胀痛、怕冷、长痘、食欲旺盛"
              className="flex-1 rounded-2xl border border-[#DFD4CE] bg-white px-4 py-2 text-[13.5px] text-[#2F2A2C] placeholder:text-[#B4A9AD] focus:border-[#8F7EC0] focus:outline-none focus:ring-2 focus:ring-[#F2EEF9]"
            />
            <Button type="button" variant="secondary" size="sm" onClick={handleAddCustom}>
              <Plus className="h-4 w-4" />
              添加
            </Button>
          </div>
          {allLibraryTags.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {allLibraryTags.map((tag) => {
                const active = customSymptoms.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleCustom(tag)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[12.5px] font-medium border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#2F2A2C] text-white border-[#2F2A2C]'
                        : 'bg-white text-[#685F63] border-[#E8DFDA] hover:bg-[#F5F0EC]'
                    }`}
                  >
                    {tag}
                    {active ? <X className="h-3 w-3 opacity-80" /> : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Note */}
        <div>
          <label className="block text-[13px] font-medium text-[#2F2A2C] mb-1.5">随手记</label>
          <textarea
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="记录当天的身体感受、饮食或压力来源..."
            className="w-full rounded-2xl border border-[#DFD4CE] bg-white px-4 py-2.5 text-[14px] text-[#2F2A2C] placeholder:text-[#B4A9AD] focus:border-[#D9788D] focus:outline-none focus:ring-2 focus:ring-[#FBECEF]"
          />
        </div>

        {error ? (
          <div className="rounded-xl bg-[#FDF0F2] border border-[#F2D0D6] px-3.5 py-2.5 text-[13px] text-[#B24F68]">
            {error}
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-3 pt-1">
          {existingLog ? (
            <Button type="button" variant="ghost" onClick={handleDelete} disabled={saving}>
              <Trash2 className="h-4 w-4 text-[#C44D5A]" />
              <span className="text-[#C44D5A]">清空该日记录</span>
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2.5">
            <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? '保存中…' : '保存日志'}
            </Button>
          </div>
        </div>
      </form>
    </ModalSheet>
  );
}
