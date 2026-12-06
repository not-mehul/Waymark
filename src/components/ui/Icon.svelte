<script lang="ts" module>
  import { icons, type IconName } from '../../util/icons';

  // Each icon's Lucide name, so it plays its own motion when pressed
  // (startIconMotion, style.md §11.5): the name in kebab case, or as here.
  const LUCIDE: Partial<Record<IconName, string>> = {
    more: 'ellipsis',
    edit: 'pencil',
    share: 'share-2',
    trash: 'trash-2',
    alert: 'triangle-alert',
    paste: 'clipboard-paste',
    swap: 'arrow-left-right',
    refresh: 'refresh-cw',
    checkSquare: 'square-check',
    chart: 'chart-column',
    qr: 'qr-code',
    scan: 'scan-line',
    maximize: 'maximize-2',
    undo: 'undo-2',
    bag: 'shopping-bag',
    walk: 'footprints'
  };
  const lucide = (name: IconName) => LUCIDE[name] ?? name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
</script>

<script lang="ts">
  let { name }: { name: IconName } = $props();
</script>

<!-- Trusted, inlined Lucide markup (src/util/icons.ts), never external data. -->
<!-- eslint-disable-next-line svelte/no-at-html-tags -->
{@html icons[name]().replace('<svg ', `<svg data-icon="${lucide(name)}" `)}
