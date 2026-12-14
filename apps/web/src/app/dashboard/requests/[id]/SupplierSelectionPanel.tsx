'use client';

import { useMemo, useState } from 'react';
import { apiAuthPost } from '@/lib/api';

interface Offer {
  supplierName: string;
  region?: string;
  price?: number;
  currency?: string;
  leadTimeDays?: number;
  inStock?: boolean;
  isAnalogue?: boolean;
  matchedLineIndex?: number;
}

interface RequestLine {
  id: string;
  sortOrder: number;
  rawLine?: string | null;
}

interface SavedSelection {
  lineId: string;
  offerIndex: number;
  reason: string;
  offerSnapshot?: Offer;
  analogueApproved?: boolean;
}

interface Props {
  requestId: string;
  lines: RequestLine[];
  offers: Offer[];
  selections: SavedSelection[];
  onSaved: () => void;
}

const reasons = [
  { value: 'price', label: 'Лучшая цена' },
  { value: 'availability', label: 'Наличие и объём' },
  { value: 'delivery', label: 'Доставка / география' },
  { value: 'lead_time', label: 'Срок поставки' },
  { value: 'payment_terms', label: 'Условия оплаты' },
  { value: 'supplier_reliability', label: 'Надёжность поставщика' },
  { value: 'technical_fit', label: 'Техническое соответствие' },
  { value: 'other', label: 'Другая причина' },
];

export function SupplierSelectionPanel({ requestId, lines, offers, selections, onSaved }: Props) {
  const [choices, setChoices] = useState<Record<string, { offerIndex: string; reason: string; comment: string; approveAnalogue: boolean }>>({});
  const [savingLine, setSavingLine] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selectedByLine = useMemo(
    () => new Map(selections.map((selection) => [selection.lineId, selection])),
    [selections],
  );

  async function save(line: RequestLine) {
    const saved = selectedByLine.get(line.id);
    const choice = choices[line.id] ?? {
      offerIndex: saved ? String(saved.offerIndex) : '',
      reason: saved?.reason ?? 'price',
      comment: '',
      approveAnalogue: saved?.analogueApproved ?? false,
    };
    if (choice.offerIndex === '') return;
    setSavingLine(line.id);
    setError(null);
    try {
      await apiAuthPost<unknown>(`/requests/${requestId}/selection`, {
        lineId: line.id,
        offerIndex: Number(choice.offerIndex),
        reason: choice.reason,
        comment: choice.comment.trim() || undefined,
        approveAnalogue: choice.approveAnalogue,
      });
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Не удалось сохранить выбор поставщика');
    } finally {
      setSavingLine(null);
    }
  }

  return (
    <section className="mt-8 rounded-lg border border-slate-800 bg-slate-900 p-5">
      <h2 className="font-medium">Выбор поставщика менеджером</h2>
      <p className="mt-1 text-xs text-slate-500">
        Система предлагает варианты. Окончательный выбор и причина фиксируются менеджером.
      </p>
      <div className="mt-4 space-y-5">
        {lines.map((line) => {
          const candidates = offers
            .map((offer, offerIndex) => ({ offer, offerIndex }))
            .filter(({ offer }) =>
              typeof offer.matchedLineIndex === 'number'
                ? offer.matchedLineIndex === line.sortOrder
                : lines.length === 1,
            );
          const saved = selectedByLine.get(line.id);
          const choice = choices[line.id] ?? {
            offerIndex: saved ? String(saved.offerIndex) : '',
            reason: saved?.reason ?? 'price',
            comment: '',
            approveAnalogue: saved?.analogueApproved ?? false,
          };
          const selectedOffer = candidates.find(({ offerIndex }) => String(offerIndex) === choice.offerIndex)?.offer;

          return (
            <div key={line.id} className="rounded-md border border-slate-800 p-4">
              <div className="text-sm font-medium">{line.rawLine ?? 'Позиция заявки'}</div>
              {saved && (
                <div className="mt-2 text-xs text-emerald-300">
                  Выбран: {saved.offerSnapshot?.supplierName ?? offers[saved.offerIndex]?.supplierName ?? 'Поставщик'}
                  {' · '}
                  {reasons.find((item) => item.value === saved.reason)?.label ?? saved.reason}
                </div>
              )}
              {candidates.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  Для этой позиции пока нет однозначно привязанных предложений.
                </p>
              ) : (
                <div className="mt-3 grid gap-3 md:grid-cols-[1fr_220px]">
                  <label className="text-xs text-slate-400">
                    Предложение поставщика
                    <select
                      value={choice.offerIndex}
                      onChange={(event) => setChoices((current) => ({
                        ...current,
                        [line.id]: { ...choice, offerIndex: event.target.value, approveAnalogue: false },
                      }))}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    >
                      <option value="">Выберите предложение</option>
                      {candidates.map(({ offer, offerIndex }) => (
                        <option key={offerIndex} value={offerIndex}>
                          {offer.supplierName} · {offer.price == null ? 'цена не указана' : `${offer.price} ${offer.currency ?? 'RUB'}`}
                          {offer.region ? ` · ${offer.region}` : ''}
                          {offer.isAnalogue ? ' · АНАЛОГ' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs text-slate-400">
                    Причина выбора
                    <select
                      value={choice.reason}
                      onChange={(event) => setChoices((current) => ({
                        ...current,
                        [line.id]: { ...choice, reason: event.target.value },
                      }))}
                      className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    >
                      {reasons.map((reason) => (
                        <option key={reason.value} value={reason.value}>{reason.label}</option>
                      ))}
                    </select>
                  </label>
                  {selectedOffer?.isAnalogue && (
                    <label className="flex items-start gap-2 text-xs text-amber-300 md:col-span-2">
                      <input
                        type="checkbox"
                        checked={choice.approveAnalogue}
                        onChange={(event) => setChoices((current) => ({
                          ...current,
                          [line.id]: { ...choice, approveAnalogue: event.target.checked },
                        }))}
                        className="mt-0.5"
                      />
                      Подтверждаю выбор технического аналога и принимаю необходимость его согласования.
                    </label>
                  )}
                  {choice.reason === 'other' && (
                    <label className="text-xs text-slate-400 md:col-span-2">
                      Комментарий
                      <input
                        maxLength={1000}
                        value={choice.comment}
                        onChange={(event) => setChoices((current) => ({
                          ...current,
                          [line.id]: { ...choice, comment: event.target.value },
                        }))}
                        className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                        placeholder="Почему выбран этот вариант?"
                      />
                    </label>
                  )}
                  <div className="md:col-span-2">
                    <button
                      type="button"
                      onClick={() => void save(line)}
                      disabled={!choice.offerIndex || (selectedOffer?.isAnalogue === true && !choice.approveAnalogue) || savingLine === line.id}
                      className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium disabled:opacity-50"
                    >
                      {savingLine === line.id ? 'Сохраняем…' : saved ? 'Обновить выбор' : 'Подтвердить выбор'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error && <p className="mt-3 text-sm text-amber-400">{error}</p>}
    </section>
  );
}
