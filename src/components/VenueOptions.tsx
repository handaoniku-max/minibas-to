import { VENUES } from '../lib/domain';

/** 会場入力（<input list="venue-options">）の候補。選ぶことも手で入力することもできる */
export default function VenueOptions() {
  return (
    <datalist id="venue-options">
      {VENUES.map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );
}
