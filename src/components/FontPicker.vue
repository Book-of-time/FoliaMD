<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { Check, ChevronDown, Search, X } from "lucide-vue-next";

const FONT_ALIASES: Record<string, string> = {
  "microsoft yahei": "微软雅黑",
  "microsoft yahei ui": "微软雅黑 UI",
  "microsoft jhenghei": "微軟正黑體",
  "microsoft jhenghei ui": "微軟正黑體 UI",
  simsun: "宋体",
  nsimsun: "新宋体",
  simhei: "黑体",
  kaiti: "楷体",
  fangsong: "仿宋",
  dengxian: "等线",
  youyuan: "幼圆",
  stsong: "华文宋体",
  stkaiti: "华文楷体",
  stfangsong: "华文仿宋",
  stxihei: "华文细黑",
  stzhongsong: "华文中宋",
  "pingfang sc": "苹方-简",
  "pingfang tc": "蘋方-繁",
  "hiragino sans gb": "冬青黑体",
  "noto sans sc": "思源黑体",
  "noto serif sc": "思源宋体",
  "source han sans sc": "思源黑体",
  "source han serif sc": "思源宋体",
  "lxgw wenkai": "霞鹜文楷",
  "lxgw wenkai screen": "霞鹜文楷 屏幕版",
  "lxgw wenkai mono": "霞鹜文楷等宽",
  "sarasa mono sc": "更纱黑体等宽",
  "sarasa gothic sc": "更纱黑体",
};

interface PickerOption {
  value: string;
  label: string;
  alias?: string;
  group: "default" | "recommended" | "installed" | "custom";
}

const props = defineProps<{
  modelValue: string;
  fonts: string[];
  recommended: string[];
  defaultLabel: string;
  recommendedLabel: string;
  installedLabel: string;
  searchPlaceholder: string;
  useCustomLabel: string;
  emptyLabel: string;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", value: string): void;
}>();

const open = ref(false);
const query = ref("");
const focusedIdx = ref(0);
const triggerRef = ref<HTMLButtonElement | null>(null);
const searchInputRef = ref<HTMLInputElement | null>(null);
const listRef = ref<HTMLDivElement | null>(null);
const panelStyle = ref<Record<string, string>>({});

function getAlias(fontName: string): string | undefined {
  return FONT_ALIASES[fontName.trim().toLowerCase()];
}

const installedLowerSet = computed(() => new Set(props.fonts.map((f) => f.toLowerCase())));

const normalizedRecommended = computed<string[]>(() => {
  if (props.fonts.length === 0) return props.recommended;
  const matched = props.recommended.filter((r) => installedLowerSet.value.has(r.toLowerCase()));
  return matched.length > 0 ? matched : props.recommended.slice(0, 6);
});

const allOptions = computed<PickerOption[]>(() => {
  const q = query.value.trim().toLowerCase();
  const out: PickerOption[] = [];

  if (!q || props.defaultLabel.toLowerCase().includes(q) || "default".includes(q) || "默认".includes(q)) {
    out.push({ value: "", label: props.defaultLabel, group: "default" });
  }

  const seen = new Set<string>();
  const matchesQuery = (name: string, alias?: string) => {
    if (!q) return true;
    return name.toLowerCase().includes(q) || (alias ? alias.toLowerCase().includes(q) : false);
  };

  for (const name of normalizedRecommended.value) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    const alias = getAlias(name);
    if (matchesQuery(name, alias)) {
      seen.add(key);
      out.push({ value: name, label: name, alias, group: "recommended" });
    }
  }

  for (const name of props.fonts) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    const alias = getAlias(name);
    if (matchesQuery(name, alias)) {
      seen.add(key);
      out.push({ value: name, label: name, alias, group: "installed" });
    }
  }

  const rawQuery = query.value.trim();
  if (rawQuery && !seen.has(rawQuery.toLowerCase())) {
    out.push({
      value: rawQuery,
      label: props.useCustomLabel.replace("{name}", rawQuery),
      group: "custom",
    });
  }

  return out;
});

watch(allOptions, (list) => {
  if (focusedIdx.value >= list.length) {
    focusedIdx.value = Math.max(0, list.length - 1);
  }
});

const displayText = computed(() => {
  const cur = props.modelValue.trim();
  if (!cur) return props.defaultLabel;
  const alias = getAlias(cur);
  return alias ? `${cur} · ${alias}` : cur;
});

function updatePanelPosition() {
  const el = triggerRef.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const width = Math.max(rect.width, 280);
  const maxLeft = Math.max(8, window.innerWidth - width - 10);
  const left = Math.min(rect.left, maxLeft);
  const spaceBelow = window.innerHeight - rect.bottom;
  const panelMaxH = 320;
  const openUp = spaceBelow < 240 && rect.top > spaceBelow;

  if (openUp) {
    panelStyle.value = {
      left: `${left}px`,
      width: `${width}px`,
      bottom: `${window.innerHeight - rect.top + 6}px`,
      maxHeight: `${Math.min(panelMaxH, rect.top - 16)}px`,
    };
  } else {
    panelStyle.value = {
      left: `${left}px`,
      width: `${width}px`,
      top: `${rect.bottom + 6}px`,
      maxHeight: `${Math.min(panelMaxH, spaceBelow - 16)}px`,
    };
  }
}

function openPicker() {
  open.value = true;
  query.value = "";
  const curLower = props.modelValue.trim().toLowerCase();
  const idx = allOptions.value.findIndex((o) => o.value.toLowerCase() === curLower);
  focusedIdx.value = idx >= 0 ? idx : 0;
  updatePanelPosition();
  void nextTick(() => {
    searchInputRef.value?.focus();
    const activeEl = listRef.value?.querySelector<HTMLElement>(".fp-opt.is-selected");
    activeEl?.scrollIntoView({ block: "nearest" });
  });
}

function closePicker() {
  open.value = false;
}

function togglePicker() {
  if (open.value) closePicker();
  else openPicker();
}

function selectOption(opt: PickerOption) {
  emit("update:modelValue", opt.value);
  closePicker();
}

function clearSelection() {
  emit("update:modelValue", "");
}

function onSearchKeydown(e: KeyboardEvent) {
  const list = allOptions.value;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    closePicker();
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    if (list.length > 0) {
      focusedIdx.value = (focusedIdx.value + 1) % list.length;
      scrollFocusedIntoView();
    }
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (list.length > 0) {
      focusedIdx.value = (focusedIdx.value - 1 + list.length) % list.length;
      scrollFocusedIntoView();
    }
  } else if (e.key === "Enter") {
    e.preventDefault();
    const target = list[focusedIdx.value];
    if (target) selectOption(target);
  }
}

function scrollFocusedIntoView() {
  void nextTick(() => {
    const el = listRef.value?.querySelectorAll<HTMLElement>(".fp-opt")?.[focusedIdx.value];
    el?.scrollIntoView({ block: "nearest" });
  });
}

function shouldShowGroupHeader(idx: number): string | null {
  const cur = allOptions.value[idx];
  if (!cur || cur.group === "default" || cur.group === "custom") return null;
  const prev = idx > 0 ? allOptions.value[idx - 1] : null;
  if (prev?.group === cur.group) return null;
  return cur.group === "recommended"
    ? props.recommendedLabel
    : `${props.installedLabel} (${props.fonts.length})`;
}

function previewFontFamily(name: string): string | undefined {
  if (!name) return undefined;
  return `"${name.replace(/"/g, '\\"')}", var(--font-ui)`;
}

function onWindowResize() {
  if (open.value) updatePanelPosition();
}

watch(open, (isOpen) => {
  if (isOpen) {
    window.addEventListener("resize", onWindowResize);
  } else {
    window.removeEventListener("resize", onWindowResize);
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("resize", onWindowResize);
});
</script>

<template>
  <div class="font-picker">
    <button
      ref="triggerRef"
      type="button"
      class="fp-trigger"
      :class="{ 'is-open': open, 'is-default': !modelValue.trim() }"
      @click="togglePicker"
    >
      <span
        class="fp-value"
        :style="modelValue.trim() ? { fontFamily: previewFontFamily(modelValue.trim()) } : undefined"
      >
        {{ displayText }}
      </span>
      <span class="fp-trigger-icons">
        <span
          v-if="modelValue.trim()"
          class="fp-clear"
          role="button"
          tabindex="-1"
          @click.stop="clearSelection"
        >
          <X :size="12" />
        </span>
        <ChevronDown :size="14" class="fp-chevron" :class="{ rotated: open }" />
      </span>
    </button>

    <Teleport to="body">
      <div v-if="open" class="fp-backdrop" @mousedown="closePicker" />
      <div v-if="open" class="fp-dropdown" :style="panelStyle" @mousedown.stop>
        <div class="fp-search">
          <Search :size="13" class="fp-search-ico" />
          <input
            ref="searchInputRef"
            v-model="query"
            type="text"
            class="fp-search-input"
            :placeholder="searchPlaceholder"
            @keydown="onSearchKeydown"
          />
          <button v-if="query" type="button" class="fp-search-clear" @click="query = ''">
            <X :size="12" />
          </button>
        </div>

        <div ref="listRef" class="fp-list">
          <div v-if="allOptions.length === 0" class="fp-empty">{{ emptyLabel }}</div>
          <template v-for="(opt, idx) in allOptions" :key="`${opt.group}::${opt.value}`">
            <div v-if="shouldShowGroupHeader(idx)" class="fp-group-label">
              {{ shouldShowGroupHeader(idx) }}
            </div>
            <button
              type="button"
              class="fp-opt"
              :class="{
                'is-selected': opt.value.toLowerCase() === modelValue.trim().toLowerCase(),
                'is-focused': idx === focusedIdx,
                'is-custom': opt.group === 'custom',
              }"
              @mouseenter="focusedIdx = idx"
              @click="selectOption(opt)"
            >
              <span class="fp-opt-main">
                <span
                  class="fp-opt-name"
                  :style="opt.group === 'recommended' || opt.group === 'installed' ? { fontFamily: previewFontFamily(opt.value) } : undefined"
                >
                  {{ opt.label }}
                </span>
                <span v-if="opt.alias" class="fp-opt-alias">{{ opt.alias }}</span>
              </span>
              <Check
                v-if="opt.value.toLowerCase() === modelValue.trim().toLowerCase()"
                :size="13"
                class="fp-check"
              />
            </button>
          </template>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.font-picker {
  position: relative;
  display: inline-flex;
  width: 240px;
}
.fp-trigger {
  width: 100%;
  height: 32px;
  padding: 0 8px 0 12px;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-pill);
  background: var(--bg-surface);
  color: var(--text-primary);
  font-size: 13px;
  cursor: pointer;
  transition: border-color 0.14s ease, background 0.14s ease;
}
.fp-trigger:hover,
.fp-trigger.is-open {
  border-color: var(--accent);
}
.fp-trigger.is-default .fp-value {
  color: var(--text-secondary);
}
.fp-value {
  flex: 1;
  min-width: 0;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fp-trigger-icons {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
  color: var(--text-muted);
}
.fp-clear {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
}
.fp-clear:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}
.fp-chevron {
  transition: transform 0.15s ease;
}
.fp-chevron.rotated {
  transform: rotate(180deg);
}

.fp-backdrop {
  position: fixed;
  inset: 0;
  z-index: 4100;
}
.fp-dropdown {
  position: fixed;
  z-index: 4105;
  display: flex;
  flex-direction: column;
  background: var(--bg-base);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
  overflow: hidden;
  color: var(--text-primary);
}
.fp-search {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 8px 6px;
  padding: 0 9px;
  height: 30px;
  border-radius: var(--radius-sm);
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  flex-shrink: 0;
}
.fp-search:focus-within {
  border-color: var(--accent);
}
.fp-search-ico {
  color: var(--text-muted);
  flex-shrink: 0;
}
.fp-search-input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text-primary);
  font-size: 12.5px;
}
.fp-search-clear {
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  padding: 2px;
}
.fp-search-clear:hover {
  color: var(--text-primary);
}

.fp-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 5px 6px;
}
.fp-empty {
  padding: 18px 10px;
  text-align: center;
  font-size: 12px;
  color: var(--text-muted);
}
.fp-group-label {
  padding: 7px 8px 3px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--text-muted);
  letter-spacing: 0.02em;
}
.fp-opt {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-primary);
  font-size: 13px;
  cursor: pointer;
  text-align: left;
  transition: background 0.1s ease;
}
.fp-opt.is-focused,
.fp-opt:hover {
  background: var(--bg-hover);
}
.fp-opt.is-selected {
  background: var(--accent-soft);
  color: var(--accent);
}
.fp-opt.is-custom .fp-opt-name {
  color: var(--accent);
  font-size: 12.5px;
}
.fp-opt-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 6px;
  overflow: hidden;
}
.fp-opt-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fp-opt-alias {
  font-size: 11px;
  color: var(--text-muted);
  flex-shrink: 0;
}
.fp-check {
  flex-shrink: 0;
  color: var(--accent);
}
</style>
