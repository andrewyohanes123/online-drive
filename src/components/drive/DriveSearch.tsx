import { Center, Group, Loader, Text } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { Spotlight } from '@mantine/spotlight'
import { IconSearch } from '@tabler/icons-react'
import { useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { FileIcon, LinkBadge } from './FileIcon'
import { errorMessage } from '#/lib/errors'
import { folderLabel, parentOf } from '#/lib/format'
import type { DriveEntry } from '#/lib/types'
import { searchDrive } from '#/server/fns/drive'

type SearchState =
  | { status: 'idle' }
  | { status: 'loading'; previous: Done | null }
  | Done
  | { status: 'error'; message: string }

interface Done {
  status: 'done'
  query: string
  results: Array<DriveEntry>
  more: boolean
  truncated: boolean
}

/**
 * Ctrl/⌘+K command palette searching file and folder names across the whole drive.
 * Folders open; files open their folder and preview the file (`?preview=`).
 */
export function DriveSearch() {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [debounced] = useDebouncedValue(query.trim(), 200)
  const [state, setState] = useState<SearchState>({ status: 'idle' })
  const requestId = useRef(0)

  useEffect(() => {
    const id = ++requestId.current
    if (!debounced) {
      setState({ status: 'idle' })
      return
    }
    setState((prev) => ({
      status: 'loading',
      previous: prev.status === 'done' ? prev : null,
    }))
    searchDrive({ data: { query: debounced } })
      .then((res) => {
        if (id === requestId.current) {
          setState({ status: 'done', query: debounced, ...res })
        }
      })
      .catch((err: unknown) => {
        if (id === requestId.current) {
          setState({ status: 'error', message: errorMessage(err) })
        }
      })
  }, [debounced])

  const open = (entry: DriveEntry) => {
    if (entry.type === 'folder') {
      void router.navigate({ to: '/drive/$', params: { _splat: entry.path } })
    } else {
      void router.navigate({
        to: '/drive/$',
        params: { _splat: parentOf(entry.path) },
        search: { preview: entry.name },
      })
    }
  }

  // keep showing the previous results while the next query loads (no flicker)
  const shown =
    state.status === 'done'
      ? state
      : state.status === 'loading'
        ? state.previous
        : null
  const typing =
    query.trim() !== '' &&
    (debounced !== query.trim() || state.status === 'loading')

  return (
    <Spotlight.Root
      query={query}
      onQueryChange={setQuery}
      shortcut={['mod + K']}
      // Ctrl+K also works while typing in a field (e.g. the folder filter)
      tagsToIgnore={[]}
      scrollable
      maxHeight={440}
    >
      <Spotlight.Search
        placeholder="Search files and folders…"
        leftSection={<IconSearch size={18} stroke={1.5} />}
        rightSection={typing ? <Loader size="xs" /> : null}
      />
      <Spotlight.ActionsList>
        {shown?.results.map((entry) => (
          <Spotlight.Action
            key={entry.path}
            onClick={() => open(entry)}
            leftSection={<FileIcon entry={entry} size={22} />}
            rightSection={entry.isLink ? <LinkBadge size={14} /> : null}
            label={entry.name}
            description={`in ${parentOf(entry.path) || folderLabel('')}`}
            highlightQuery
          />
        ))}
        {query.trim() === '' && (
          <Spotlight.Empty>
            Type to search every folder in the drive
          </Spotlight.Empty>
        )}
        {state.status === 'error' && (
          <Spotlight.Empty>
            <Text c="red" size="sm">
              {state.message}
            </Text>
          </Spotlight.Empty>
        )}
        {state.status === 'done' &&
          state.query === query.trim() &&
          state.results.length === 0 && (
            <Spotlight.Empty>
              {state.truncated
                ? 'No matches found before the search limit was reached'
                : `Nothing named like “${state.query}”`}
            </Spotlight.Empty>
          )}
        {state.status === 'loading' && !state.previous && (
          <Center py="md">
            <Loader size="sm" />
          </Center>
        )}
      </Spotlight.ActionsList>
      {shown && (shown.more || shown.truncated) && shown.results.length > 0 && (
        <Spotlight.Footer>
          <Group gap={6}>
            <Text size="xs" c="dimmed">
              {shown.truncated
                ? 'The search stopped early in a very large drive, so some matches may be missing.'
                : `Showing the first ${shown.results.length} matches.`}{' '}
              Type more of the name to narrow it down.
            </Text>
          </Group>
        </Spotlight.Footer>
      )}
    </Spotlight.Root>
  )
}
