export const KIWI_QUEUE_ID = 2400
export const KIWI_MATCH_HISTORY_TAG = 'q_2400'
export const KIWI_AUGMENT_ID_MIN = 1001
export const KIWI_AUGMENT_ID_MAX = 3000

export type HexTeamSide = 'ally' | 'enemy' | 'both'

export type KiwiHexParticipant = {
  puuid: string
  teamId: number
  championId: number
  augments: number[]
}

export type KiwiHexGame = {
  gameId: number
  participants: KiwiHexParticipant[]
}

export type KiwiChampionHexQuery = {
  selfPuuid: string
  championId: number
  augmentId: number
  side: HexTeamSide
}

export type KiwiChampionHexStats = {
  scannedGames: number
  sampleGames: number
  appearanceGames: number
  appearanceRate: number | null
}

type ParticipantAugmentFields = {
  playerAugment1?: number
  playerAugment2?: number
  playerAugment3?: number
  playerAugment4?: number
  playerAugment5?: number
  playerAugment6?: number
}

export function collectAugmentIds(participant: ParticipantAugmentFields): number[] {
  return [
    participant.playerAugment1,
    participant.playerAugment2,
    participant.playerAugment3,
    participant.playerAugment4,
    participant.playerAugment5,
    participant.playerAugment6
  ].filter((id): id is number => typeof id === 'number' && id > 0)
}

export function isKiwiAugmentId(id: number): boolean {
  return id >= KIWI_AUGMENT_ID_MIN && id <= KIWI_AUGMENT_ID_MAX
}

export function toKiwiHexGame(game: {
  gameId: number
  queueId?: number
  gameMode?: string
  participants: Array<
    ParticipantAugmentFields & {
      puuid: string
      teamId: number
      championId: number
    }
  >
}): KiwiHexGame | null {
  if (game.queueId !== KIWI_QUEUE_ID && game.gameMode !== 'KIWI') {
    return null
  }

  return {
    gameId: game.gameId,
    participants: game.participants.map((participant) => ({
      puuid: participant.puuid,
      teamId: participant.teamId,
      championId: participant.championId,
      augments: collectAugmentIds(participant)
    }))
  }
}

function participantsOnSide(
  game: KiwiHexGame,
  selfPuuid: string,
  side: HexTeamSide
): KiwiHexParticipant[] | null {
  const self = game.participants.find((participant) => participant.puuid === selfPuuid)
  if (!self) {
    return null
  }

  if (side === 'both') {
    return game.participants
  }

  if (side === 'ally') {
    return game.participants.filter((participant) => participant.teamId === self.teamId)
  }

  return game.participants.filter((participant) => participant.teamId !== self.teamId)
}

export function queryKiwiChampionHexAppearance(
  games: KiwiHexGame[],
  query: KiwiChampionHexQuery
): KiwiChampionHexStats {
  let scannedGames = 0
  let sampleGames = 0
  let appearanceGames = 0

  for (const game of games) {
    const sideParticipants = participantsOnSide(game, query.selfPuuid, query.side)
    if (!sideParticipants) {
      continue
    }

    scannedGames += 1

    const championPlayers = sideParticipants.filter(
      (participant) => participant.championId === query.championId
    )
    if (championPlayers.length === 0) {
      continue
    }

    sampleGames += 1

    const championPickedAugment = championPlayers.some((participant) =>
      participant.augments.includes(query.augmentId)
    )
    if (championPickedAugment) {
      appearanceGames += 1
    }
  }

  return {
    scannedGames,
    sampleGames,
    appearanceGames,
    appearanceRate: sampleGames === 0 ? null : appearanceGames / sampleGames
  }
}

export const KIWI_QUERY_SLOT_COUNT = 5
export const KIWI_HEX_SLOT_COUNT = 4

export type EnemyChampionEntry = {
  puuid: string
  championId: number
}

export type KiwiQuerySlot = {
  championId: number | null
  augmentIds: (number | null)[]
}

export function createEmptyHexSlots(slotCount = KIWI_HEX_SLOT_COUNT): (number | null)[] {
  return Array.from({ length: slotCount }, () => null)
}

export function createEmptyQuerySlots(
  queryCount = KIWI_QUERY_SLOT_COUNT,
  hexCount = KIWI_HEX_SLOT_COUNT
): KiwiQuerySlot[] {
  return Array.from({ length: queryCount }, () => ({
    championId: null,
    augmentIds: createEmptyHexSlots(hexCount)
  }))
}

export function fillChampionQuerySlots(
  enemies: EnemyChampionEntry[],
  slotCount = KIWI_QUERY_SLOT_COUNT
): (number | null)[] {
  return Array.from({ length: slotCount }, (_, index) => enemies[index]?.championId ?? null)
}

export function applyEnemyChampionsToQuerySlots(
  slots: KiwiQuerySlot[],
  enemies: EnemyChampionEntry[],
  queryCount = KIWI_QUERY_SLOT_COUNT,
  hexCount = KIWI_HEX_SLOT_COUNT
): KiwiQuerySlot[] {
  const championIds = fillChampionQuerySlots(enemies, queryCount)

  return Array.from({ length: queryCount }, (_, index) => ({
    championId: championIds[index] ?? null,
    augmentIds: Array.from(
      { length: hexCount },
      (__, hexIndex) => slots[index]?.augmentIds[hexIndex] ?? null
    )
  }))
}

export function syncQuerySlotsWithMatch(
  slots: KiwiQuerySlot[],
  enemies: EnemyChampionEntry[],
  inMatch: boolean,
  queryCount = KIWI_QUERY_SLOT_COUNT,
  hexCount = KIWI_HEX_SLOT_COUNT
): KiwiQuerySlot[] {
  if (enemies.length > 0) {
    return applyEnemyChampionsToQuerySlots(slots, enemies, queryCount, hexCount)
  }

  const targetCount = inMatch ? queryCount : 1
  if (slots.length === targetCount) {
    return slots
  }

  return Array.from({ length: targetCount }, (_, index) => ({
    championId: slots[index]?.championId ?? null,
    augmentIds: Array.from(
      { length: hexCount },
      (__, hexIndex) => slots[index]?.augmentIds[hexIndex] ?? null
    )
  }))
}

const SHARED_TEAM_KEYS = new Set(['TEAM-ALL', 'LOBBY'])

export function collectEnemyChampions(
  selfPuuid: string | null | undefined,
  teams: Record<string, string[]>,
  championSelections: Record<string, number>
): EnemyChampionEntry[] {
  if (!selfPuuid) {
    return []
  }

  const teamEntries = Object.entries(teams)
  const sidedTeams = teamEntries.filter(([teamId]) => !SHARED_TEAM_KEYS.has(teamId))
  const searchSpace = sidedTeams.length >= 2 ? sidedTeams : teamEntries

  const selfTeam = searchSpace.find(([, puuids]) => puuids.includes(selfPuuid))
  if (!selfTeam) {
    return []
  }

  const [selfTeamId] = selfTeam

  return searchSpace
    .filter(([teamId]) => teamId !== selfTeamId)
    .flatMap(([, puuids]) => puuids)
    .map((puuid) => ({ puuid, championId: championSelections[puuid] }))
    .filter((entry): entry is EnemyChampionEntry => typeof entry.championId === 'number' && entry.championId > 0)
}
