'use client';

import type { ImportCallersResult } from '@klikerim/contracts';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { pickNameAndPhone, readPasted, readSheetFile, SheetError, type ListRow } from '@/lib/sheet';
import { tell } from './Dialog';
import { Button, Card } from './ui';

const CHUNK = 500;

/**
 * A list of names and phone numbers from Excel (or CSV, or pasted from Excel). Callers on the
 * list show by name from their first call; numbers not on it can still join and are named here.
 */
export function ImportCallers({ onDone }: { onDone: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ListRow[] | null>(null);
  const [source, setSource] = useState('');
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);

  async function fromFile(file: File) {
    try {
      const found = pickNameAndPhone(await readSheetFile(file));
      await show(found, file.name);
    } catch (e) {
      await tell({
        title: 'לא הצלחנו לקרוא את הקובץ',
        message: e instanceof SheetError ? e.message : 'נסו לשמור אותו כ־xlsx או כ־CSV.',
        tone: 'danger',
      });
    }
  }

  async function show(found: ListRow[], from: string) {
    if (found.length === 0) {
      await tell({
        title: 'לא נמצאו שמות וטלפונים',
        message: 'צריך עמודה של שמות ועמודה של מספרי טלפון (אפשר עם כותרות: "שם", "טלפון").',
        tone: 'warning',
      });
      return;
    }
    setRows(found);
    setSource(from);
    setPasting(false);
  }

  async function save() {
    if (!rows) return;
    setBusy(true);
    const total: ImportCallersResult = { added: 0, updated: 0, invalid: [] };
    try {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const r = await api<ImportCallersResult>('/api/callers/import', {
          method: 'POST',
          body: { rows: rows.slice(i, i + CHUNK) },
        });
        total.added += r.added;
        total.updated += r.updated;
        total.invalid.push(...r.invalid.map((x) => ({ ...x, row: x.row + i })));
      }
      setRows(null);
      onDone();
      const bad = total.invalid.length;
      await tell({
        title: 'הרשימה נטענה',
        message:
          `נוספו ${total.added} מתקשרים, ועודכנו השמות של ${total.updated}.` +
          (bad
            ? ` ${bad} שורות דולגו כי המספר אינו תקין (למשל ${total.invalid
                .slice(0, 3)
                .map((x) => x.phone)
                .join(', ')}).`
            : ''),
        tone: bad ? 'warning' : 'info',
      });
    } catch (e) {
      await tell({
        title: 'הטעינה נכשלה',
        message: e instanceof Error ? e.message : String(e),
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl">רשימת משתתפים מאקסל</h2>
          <p className="text-sm text-ink-soft">
            עמודת שם ועמודת טלפון. מי שברשימה יופיע בשמו על המסך; מספרים שאינם ברשימה יכולים להצטרף
            בכל זאת, ותוכלו לכתוב את שמם כאן או בחדר ההמתנה.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            tone="ghost"
            disabled={busy}
            aria-expanded={pasting}
            onClick={() => setPasting((p) => !p)}
          >
            הדבקה מאקסל
          </Button>
          <Button tone="primary" disabled={busy} onClick={() => fileRef.current?.click()}>
            ⬆ בחירת קובץ
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.csv,.txt,.xls"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void fromFile(f);
            }}
          />
        </div>
      </div>

      {pasting && (
        <div className="flex flex-col gap-2">
          <textarea
            aria-label="הדבקת רשימה"
            placeholder={'העתיקו מאקסל שתי עמודות (שם וטלפון) והדביקו כאן\nמשה כהן\t0501234567'}
            rows={5}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            className="rounded-3xl border-2 border-lilac-line bg-mist px-5 py-3 outline-none focus:border-violet"
          />
          <Button
            tone="primary"
            disabled={busy || pasted.trim() === ''}
            onClick={() => void show(pickNameAndPhone(readPasted(pasted)), 'ההדבקה')}
            className="self-start"
          >
            בדיקת הרשימה
          </Button>
        </div>
      )}

      {rows && (
        <div className="flex flex-col gap-3 rounded-3xl bg-mist p-4">
          <p>
            נמצאו <strong>{rows.length}</strong> שורות ב{source.startsWith('ההדבקה') ? '' : 'קובץ '}
            {source}. כך זה ייראה:
          </p>
          <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {rows.slice(0, 6).map((r, i) => (
              <li key={i} className="flex justify-between gap-3 rounded-full bg-white px-4 py-1.5">
                <span dir="auto">{r.name}</span>
                <span dir="ltr" className="text-ink-soft">
                  {r.phone}
                </span>
              </li>
            ))}
          </ul>
          {rows.length > 6 && <p className="text-sm text-ink-soft">ועוד {rows.length - 6}…</p>}
          <div className="flex flex-wrap gap-2">
            <Button tone="mint" disabled={busy} onClick={() => void save()}>
              {busy ? 'טוען…' : `✓ טעינת ${rows.length} משתתפים`}
            </Button>
            <Button tone="ghost" disabled={busy} onClick={() => setRows(null)}>
              ביטול
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
