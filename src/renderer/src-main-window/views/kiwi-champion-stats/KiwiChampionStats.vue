<template>
  <div class="h-full min-h-0 overflow-auto">
    <div class="flex flex-col p-5">
    <div class="mb-1 text-lg font-bold">{{ t('kiwiChampionStats.title') }}</div>
    <p class="mb-4 max-w-3xl text-sm text-black/60 dark:text-white/60">
      {{ t('kiwiChampionStats.description') }}
    </p>

    <div v-if="!lcs.isConnected" class="text-sm text-black/70 dark:text-white/70">
      {{ t('kiwiChampionStats.needClient') }}
    </div>

    <div v-else-if="!canQueryHistory" class="text-sm text-black/70 dark:text-white/70">
      {{ t('kiwiChampionStats.needSgp') }}
    </div>

    <div v-else-if="!selfPuuid" class="text-sm text-black/70 dark:text-white/70">
      {{ t('kiwiChampionStats.needSummoner') }}
    </div>

    <template v-else>
      <div class="mb-4 flex flex-col gap-1">
        <div class="text-sm font-bold">{{ t('kiwiChampionStats.side') }}</div>
        <NRadioGroup v-model:value="side" name="kiwi-hex-side" size="small">
          <NRadioButton v-for="option in sideOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </NRadioButton>
        </NRadioGroup>
      </div>

      <div v-if="loadError" class="mb-3 text-sm text-red-500">
        {{ t('kiwiChampionStats.loadError') }}
      </div>

      <div v-if="isLoading && !games.length" class="mb-3 text-sm text-black/70 dark:text-white/70">
        {{ t('kiwiChampionStats.loading') }}
      </div>

      <div
        v-else-if="!games.length && !isLoading"
        class="mb-3 text-sm text-black/70 dark:text-white/70"
      >
        {{ t('kiwiChampionStats.noGames') }}
      </div>

      <div v-else class="mb-3 text-sm text-black/80 dark:text-white/80">
        {{ scannedLabel }}
      </div>

      <div class="flex flex-col gap-3">
        <div
          v-for="(slot, slotIndex) in querySlots"
          :key="slotIndex"
          class="rounded border border-solid border-black/10 bg-black/15 p-3 dark:border-white/15 dark:bg-black/30"
        >
          <div class="mb-3 flex max-w-xs flex-col gap-1">
            <div class="text-sm font-bold">{{ t('kiwiChampionStats.champion') }}</div>
            <NSelect
              :value="slot.championId"
              filterable
              clearable
              :options="championOptions"
              :render-label="renderChampionLabel"
              :placeholder="t('kiwiChampionStats.championPlaceholder')"
              class="w-72 max-w-full"
              @update:value="(value) => setChampionId(slotIndex, value)"
            />
          </div>

          <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <div v-for="(_, hexIndex) in slot.augmentIds" :key="hexIndex" class="flex flex-col gap-1">
              <div class="text-sm font-bold">
                {{ t('kiwiChampionStats.augment') }} {{ hexIndex + 1 }}
              </div>
              <NSelect
                :value="slot.augmentIds[hexIndex]"
                filterable
                clearable
                :options="augmentOptions"
                :render-label="renderAugmentLabel"
                :placeholder="t('kiwiChampionStats.augmentPlaceholder')"
                class="w-full"
                @update:value="(value) => setAugmentId(slotIndex, hexIndex, value)"
              />
              <template v-if="hexResult(slotIndex, hexIndex)">
                <div class="text-xs text-black/60 dark:text-white/60">
                  {{ t('kiwiChampionStats.rate') }}
                </div>
                <div class="text-xl font-bold">
                  {{ formatRate(hexResult(slotIndex, hexIndex)?.appearanceRate ?? null) }}
                </div>
                <div class="text-xs text-black/80 dark:text-white/80">
                  {{
                    t('kiwiChampionStats.sample', {
                      count: hexResult(slotIndex, hexIndex)?.sampleGames ?? 0,
                      side: t(`kiwiChampionStats.sides.${side}`)
                    })
                  }}
                </div>
                <div class="text-xs text-black/80 dark:text-white/80">
                  {{
                    t('kiwiChampionStats.appearance', {
                      count: hexResult(slotIndex, hexIndex)?.appearanceGames ?? 0
                    })
                  }}
                </div>
              </template>
              <div v-else class="text-xs text-black/50 dark:text-white/50">
                {{
                  slot.championId
                    ? t('kiwiChampionStats.emptyHex')
                    : t('kiwiChampionStats.emptySlot')
                }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
    </div>
  </div>
</template>

<script setup lang="tsx">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import AugmentDisplay from '@renderer-shared/components/widgets/AugmentDisplay.vue'
import { useInstance } from '@renderer-shared/shards'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import { useExtraAssetsStore } from '@renderer-shared/shards/extra-assets/store'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { useOngoingGameStore } from '@renderer-shared/shards/ongoing-game/store'
import { SgpRenderer } from '@renderer-shared/shards/sgp'
import { useSgpStore } from '@renderer-shared/shards/sgp/store'
import {
  collectEnemyChampions,
  createEmptyQuerySlots,
  KIWI_MATCH_HISTORY_TAG,
  queryKiwiChampionHexAppearance,
  syncQuerySlotsWithMatch,
  toKiwiHexGame,
  type HexTeamSide,
  type KiwiChampionHexStats,
  type KiwiHexGame,
  type KiwiQuerySlot
} from '@shared/data-adapter/kiwi-champion-hex-stats'
import { useTranslation } from 'i18next-vue'
import { NRadioButton, NRadioGroup, NSelect, type SelectOption } from 'naive-ui'
import { computed, onMounted, ref, watch } from 'vue'

const PAGE_SIZE = 50
const MAX_GAMES = 200

const { t } = useTranslation()
const as = useAppCommonStore()
const extraAssets = useExtraAssetsStore()
const lcs = useLeagueClientStore()
const ogs = useOngoingGameStore()
const sgps = useSgpStore()
const sgp = useInstance(SgpRenderer)

const querySlots = ref<KiwiQuerySlot[]>(createEmptyQuerySlots(1))
const side = ref<HexTeamSide>('enemy')
const games = ref<KiwiHexGame[]>([])
const nextIndex = ref(0)
const hasMore = ref(true)
const isLoading = ref(false)
const loadError = ref(false)

const selfPuuid = computed(() => lcs.summoner.me?.puuid ?? null)
const inMatch = computed(() => {
  const phase = ogs.queryStage.phase
  return phase === 'champ-select' || phase === 'in-game'
})
const enemyChampions = computed(() =>
  collectEnemyChampions(selfPuuid.value, ogs.teams, ogs.championSelections)
)
const canQueryHistory = computed(
  () => sgps.availability.serversSupported.matchHistory && sgps.isTokenReady
)

const sideOptions = computed(() =>
  (['ally', 'enemy', 'both'] as const).map((value) => ({
    value,
    label: t(`kiwiChampionStats.sides.${value}`)
  }))
)

const championOptions = computed(() =>
  Object.values(lcs.gameData.champions ?? {})
    .filter((champion) => champion.id > 0)
    .toSorted((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
    .map((champion) => ({
      label: champion.name,
      value: champion.id
    }))
)

const isZhLocale = computed(() => as.settings.locale.toLowerCase() === 'zh-cn')

const kiwiAugmentLabel = (augment: { augmentID: number; name_cn: string; name_en: string }) => {
  if (isZhLocale.value) {
    return augment.name_cn || augment.name_en || String(augment.augmentID)
  }

  return augment.name_en || augment.name_cn || String(augment.augmentID)
}

const isLiveGtimgKiwiAugment = (augment: { isPBE?: number | string | boolean }) => {
  return augment.isPBE !== 1 && augment.isPBE !== '1' && augment.isPBE !== true
}

const augmentOptions = computed(() =>
  (extraAssets.gtimg.kiwiAugments ?? [])
    .filter((augment) => isLiveGtimgKiwiAugment(augment))
    .toSorted((a, b) => a.name_cn.localeCompare(b.name_cn, 'zh-CN'))
    .map((augment) => ({
      label: kiwiAugmentLabel(augment),
      value: augment.augmentID
    }))
)

const renderChampionLabel = (option: SelectOption) => {
  if (option.type === 'group' || typeof option.value !== 'number') {
    return <span>{option.label as string}</span>
  }

  return (
    <div class="flex items-center gap-2">
      <ChampionIcon championId={option.value} class="size-5" />
      <span class="truncate text-sm">{option.label as string}</span>
    </div>
  )
}

const renderAugmentLabel = (option: SelectOption) => {
  if (option.type === 'group' || typeof option.value !== 'number') {
    return <span>{option.label as string}</span>
  }

  return (
    <div class="flex items-center gap-2">
      <AugmentDisplay augmentId={option.value} size={20} />
      <span class="truncate text-sm">{option.label as string}</span>
    </div>
  )
}

const setChampionId = (slotIndex: number, value: string | number | null) => {
  querySlots.value = querySlots.value.map((slot, index) =>
    index === slotIndex
      ? { ...slot, championId: typeof value === 'number' ? value : null }
      : slot
  )
}

const setAugmentId = (slotIndex: number, hexIndex: number, value: string | number | null) => {
  querySlots.value = querySlots.value.map((slot, index) => {
    if (index !== slotIndex) {
      return slot
    }

    const augmentIds = [...slot.augmentIds]
    augmentIds[hexIndex] = typeof value === 'number' ? value : null
    return { ...slot, augmentIds }
  })
}

const scannedGames = computed(() => {
  if (!selfPuuid.value) {
    return games.value.length
  }

  return queryKiwiChampionHexAppearance(games.value, {
    selfPuuid: selfPuuid.value,
    championId: -1,
    augmentId: -1,
    side: side.value
  }).scannedGames
})

const scannedLabel = computed(() =>
  t('kiwiChampionStats.scanned', { scanned: scannedGames.value })
)

const hexResults = computed(() =>
  querySlots.value.map((slot) =>
    slot.augmentIds.map((augmentId) => {
      if (!selfPuuid.value || !slot.championId || !augmentId || !games.value.length) {
        return null
      }

      return queryKiwiChampionHexAppearance(games.value, {
        selfPuuid: selfPuuid.value,
        championId: slot.championId,
        augmentId,
        side: side.value
      })
    })
  )
)

const hexResult = (slotIndex: number, hexIndex: number): KiwiChampionHexStats | null => {
  return hexResults.value[slotIndex]?.[hexIndex] ?? null
}

const formatRate = (rate: number | null) => {
  if (rate === null) {
    return t('kiwiChampionStats.noSample')
  }

  return `${(rate * 100).toFixed(1)}%`
}

const resetAndLoad = async () => {
  games.value = []
  nextIndex.value = 0
  hasMore.value = true
  loadError.value = false
  await loadGames(true)
  while (hasMore.value && !loadError.value && games.value.length < MAX_GAMES) {
    await loadGames(false)
  }
}

const loadGames = async (replace: boolean) => {
  if (!selfPuuid.value || !canQueryHistory.value || isLoading.value) {
    return
  }

  if (!replace && !hasMore.value) {
    return
  }

  isLoading.value = true
  loadError.value = false

  try {
    const startIndex = replace ? 0 : nextIndex.value
    const remaining = MAX_GAMES - (replace ? 0 : games.value.length)
    const count = Math.min(PAGE_SIZE, remaining)
    if (count <= 0) {
      hasMore.value = false
      return
    }

    const { data } = await sgp.api.matchHistoryQuery.getMatchHistorySummaryByPlayerPuuid(
      selfPuuid.value,
      {
        startIndex,
        count,
        tag: KIWI_MATCH_HISTORY_TAG
      }
    )

    const page = (data.games ?? [])
      .map((summary) =>
        toKiwiHexGame({
          gameId: summary.json.gameId,
          queueId: summary.json.queueId,
          gameMode: summary.json.gameMode,
          participants: summary.json.participants
        })
      )
      .filter((item): item is KiwiHexGame => item !== null)

    games.value = replace ? page : [...games.value, ...page]
    nextIndex.value = startIndex + (data.games?.length ?? 0)
    hasMore.value = (data.games?.length ?? 0) >= count && games.value.length < MAX_GAMES
  } catch (error) {
    console.error('failed to load kiwi match history', error)
    loadError.value = true
  } finally {
    isLoading.value = false
  }
}

watch(
  () => [lcs.isConnected, canQueryHistory.value, selfPuuid.value] as const,
  ([isConnected, ready, puuid]) => {
    if (isConnected && ready && puuid && !games.value.length && !isLoading.value) {
      void resetAndLoad()
    }
  }
)

watch(
  [enemyChampions, inMatch],
  ([enemies, playing]) => {
    const next = syncQuerySlotsWithMatch(querySlots.value, enemies, playing)
    if (next !== querySlots.value) {
      querySlots.value = next
    }
  },
  { immediate: true }
)

onMounted(() => {
  if (lcs.isConnected && canQueryHistory.value && selfPuuid.value) {
    void resetAndLoad()
  }
})
</script>
