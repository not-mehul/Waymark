<script lang="ts">
  // The package's clock (style.md §8.6), spoken to in Waymark's own times:
  // a Temporal PlainTime in, a PlainTime out, and the 12/24-hour setting
  // passed through as a locale so the picker reads like every other clock.
  import { TimeField } from 'dusk-dawn';
  import { localTime, type LocalTime } from '../../domain/time';
  import { clockSettings } from '../../domain/time-text';

  interface Props {
    label: string;
    id: string;
    /** Null shows the field empty. */
    value: LocalTime | null;
    onchange: (time: LocalTime) => void;
  }

  let { label, id, value, onchange }: Props = $props();

  const pad = (n: number) => String(n).padStart(2, '0');
  const text = $derived(value ? `${pad(value.hour)}:${pad(value.minute)}` : '');
  const locale = $derived(clockSettings.use24Hour ? 'en-GB' : 'en-US');

  function changed(next: string) {
    const [hour, minute] = next.split(':').map(Number);
    onchange(localTime(hour ?? 0, minute ?? 0));
  }
</script>

<TimeField {label} {id} value={text} {locale} onchange={changed} />
