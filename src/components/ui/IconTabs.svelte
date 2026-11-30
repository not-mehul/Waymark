<script lang="ts" generics="V extends string">
  // The trip's views as icons, centred and sharing the width, with the amber
  // rule of the design system's TabRail under the chosen one. Each tab's name
  // is its accessible name and its tooltip.
  import { tick } from 'svelte';
  import type { IconName } from '../../util/icons';
  import Icon from './Icon.svelte';

  interface Tab {
    id: V;
    label: string;
    icon: IconName;
    domId?: string;
    controls?: string;
  }

  let {
    tabs,
    value,
    label,
    onselect
  }: { tabs: readonly Tab[]; value: V; label: string; onselect: (id: V) => void } = $props();

  let rail: HTMLDivElement;
  let ruleX = $state(0);
  let ruleWidth = $state(0);

  function place() {
    const active = rail?.querySelector<HTMLElement>('[aria-selected="true"]');
    // The rule is the icon's width, not the tab's, under its centre.
    const icon = active?.querySelector<HTMLElement>('svg');
    if (!active || !icon) return;
    ruleWidth = icon.getBoundingClientRect().width + 16;
    ruleX = active.offsetLeft + (active.offsetWidth - ruleWidth) / 2;
  }

  $effect(() => {
    void value;
    void tick().then(place);
  });
  $effect(() => {
    const observer = new ResizeObserver(() => place());
    observer.observe(rail);
    return () => observer.disconnect();
  });

  function onkeydown(event: KeyboardEvent) {
    const i = Math.max(
      0,
      tabs.findIndex((t) => t.id === value)
    );
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const tab = tabs[(i + step + tabs.length) % tabs.length];
    if (!tab) return;
    onselect(tab.id);
    void tick().then(() => rail.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
  }
</script>

<div
  class="icon-tabs"
  role="tablist"
  aria-label={label}
  tabindex="-1"
  bind:this={rail}
  style:--rule-x="{ruleX}px"
  style:--rule-width="{ruleWidth}px"
  {onkeydown}
>
  {#each tabs as tab (tab.id)}
    <button
      type="button"
      role="tab"
      id={tab.domId}
      aria-controls={tab.controls}
      aria-selected={tab.id === value}
      aria-label={tab.label}
      title={tab.label}
      tabindex={tab.id === value ? 0 : -1}
      onclick={() => onselect(tab.id)}
    >
      <Icon name={tab.icon} />
    </button>
  {/each}
  <span class="icon-tabs-rule" aria-hidden="true"></span>
</div>

<style>
  .icon-tabs {
    position: relative;
    display: flex;
    justify-content: center;
    border-bottom: 1px solid var(--border-soft);
  }
  [role='tab'] {
    display: grid;
    flex: 1 1 0;
    max-width: 6rem;
    min-height: 52px;
    place-items: center;
    padding: 0;
    color: var(--text-dim);
    background: none;
    border: 0;
    cursor: pointer;
    transition: color var(--spring-effects-fast-dur) var(--spring-effects-fast);
  }
  [role='tab']:hover {
    color: var(--text-heading);
  }
  [role='tab'][aria-selected='true'] {
    color: var(--accent-amber);
  }
  [role='tab']:focus-visible {
    outline-offset: -4px;
  }
  [role='tab'] :global(svg) {
    width: 22px;
    height: 22px;
  }
  .icon-tabs-rule {
    position: absolute;
    left: 0;
    bottom: -1px;
    width: var(--rule-width, 0);
    height: 3px;
    border-radius: 3px 3px 0 0;
    background: var(--accent-amber);
    transform: translateX(var(--rule-x, 0));
    transition:
      transform var(--spring-spatial-default-dur) var(--spring-spatial-default),
      width var(--spring-spatial-default-dur) var(--spring-spatial-default);
  }
  @media (prefers-reduced-motion: reduce) {
    .icon-tabs-rule {
      transition: none;
    }
  }
</style>
