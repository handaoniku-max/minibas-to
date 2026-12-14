import { useEffect, useRef, useState } from 'react';
import { VENUES } from '../lib/domain';

/**
 * 会場の入力。よく使う会場はラジオボタンで選び、「その他」のときだけ入力欄を出す
 * （スマホでキーボードが出て見づらくならないように）。
 */
export default function VenueField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const isPreset = VENUES.some((v) => v.name === value);
  const [other, setOther] = useState(!isPreset && value !== '');
  const otherInput = useRef<HTMLInputElement>(null);

  // 外から値が変わったとき（保存・読み直し）に選択を合わせる
  useEffect(() => {
    if (VENUES.some((v) => v.name === value)) setOther(false);
    else if (value !== '') setOther(true);
  }, [value]);

  return (
    <div className="venue-field">
      <div className="venue-options" role="radiogroup" aria-label="会場">
        {VENUES.map((v) => (
          <label key={v.name} className={`venue-option ${!other && value === v.name ? 'on' : ''}`}>
            <input
              type="radio"
              name="venue"
              checked={!other && value === v.name}
              onChange={() => {
                setOther(false);
                onChange(v.name);
              }}
            />
            {v.label}
          </label>
        ))}
        <label className={`venue-option ${other ? 'on' : ''}`}>
          <input
            type="radio"
            name="venue"
            checked={other}
            onChange={() => {
              setOther(true);
              onChange('');
              // 「その他」を選んだときだけ入力欄にフォーカスする（画面を開いただけではキーボードを出さない）
              setTimeout(() => otherInput.current?.focus());
            }}
          />
          その他
        </label>
      </div>
      {other && (
        <input
          ref={otherInput}
          className="input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="会場名を入力"
        />
      )}
    </div>
  );
}
