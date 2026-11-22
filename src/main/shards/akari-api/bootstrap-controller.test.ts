import { DEFAULT_AKARI_SERVICE_BASE_URLS } from '@shared/shards/akari-api'
import axios, { type AxiosInstance } from 'axios'
import { describe, expect, it, vi } from 'vitest'

import { AkariApiBootstrapController } from './bootstrap-controller'

vi.mock('electron', () => ({
  app: {
    getVersion: () => '1.5.0'
  }
}))

const bootstrap = (generation: number) => ({
  schemaVersion: 1 as const,
  generation,
  baseUrls: {
    api: `https://api-${generation}.example.com`,
    static: `https://static-${generation}.example.com`
  }
})

function setup(localGeneration: number, remoteGeneration: number) {
  const settingService = {
    jsonConfigFileExists: vi.fn().mockResolvedValue(true),
    readFromJsonConfigFile: vi.fn().mockResolvedValue(bootstrap(localGeneration)),
    writeToJsonConfigFile: vi.fn().mockResolvedValue(undefined),
    deleteJsonConfigFile: vi.fn().mockResolvedValue(undefined)
  }
  const logger = { info: vi.fn(), warn: vi.fn() }
  const npmHttp = {
    get: vi.fn().mockResolvedValue({
      data: {
        akariBootstrap: bootstrap(remoteGeneration)
      }
    })
  } as unknown as AxiosInstance
  const controller = new AkariApiBootstrapController(
    settingService as never,
    logger as never,
    { createAxiosClient: axios.create },
    npmHttp
  )

  return {
    controller,
    logger,
    npmHttp,
    settingService
  }
}

describe('Akari API bootstrap controller', () => {
  it('skips official npm bootstrap and local cache, keeping built-in default URLs', async () => {
    const { controller, npmHttp, settingService, logger } = setup(1, 2)

    await controller.init()

    expect(controller.apiHttp.defaults.baseURL).toBe(DEFAULT_AKARI_SERVICE_BASE_URLS.api)
    expect(controller.staticHttp.defaults.baseURL).toBe(DEFAULT_AKARI_SERVICE_BASE_URLS.static)
    expect(npmHttp.get).not.toHaveBeenCalled()
    expect(settingService.readFromJsonConfigFile).not.toHaveBeenCalled()
    expect(settingService.writeToJsonConfigFile).not.toHaveBeenCalled()
    expect(logger.info).toHaveBeenCalledWith(
      'Official Akari API bootstrap is disabled; using built-in default base URLs'
    )
  })

  it('does not delete a local bootstrap cache while official bootstrap is disabled', async () => {
    const settingService = {
      jsonConfigFileExists: vi.fn().mockResolvedValue(true),
      readFromJsonConfigFile: vi.fn().mockResolvedValue({ schemaVersion: 2 }),
      writeToJsonConfigFile: vi.fn(),
      deleteJsonConfigFile: vi.fn().mockResolvedValue(undefined)
    }
    const npmHttp = {
      get: vi.fn().mockResolvedValue({ data: {} })
    } as unknown as AxiosInstance
    const controller = new AkariApiBootstrapController(
      settingService as never,
      { info: vi.fn(), warn: vi.fn() } as never,
      { createAxiosClient: axios.create },
      npmHttp
    )

    await controller.init()

    expect(settingService.deleteJsonConfigFile).not.toHaveBeenCalled()
    expect(settingService.readFromJsonConfigFile).not.toHaveBeenCalled()
    expect(npmHttp.get).not.toHaveBeenCalled()
  })
})
