import {
  Group,
  Kbd,
  Modal,
  SimpleGrid,
  Stack,
  Table,
  Text,
} from '@mantine/core'
import { MOUSE_GESTURES, SHORTCUTS, useKeyLabels } from '#/lib/shortcuts'
import type { ShortcutId } from '#/lib/shortcuts'

/** Dimmed key hint for menu items' right section, e.g. `Ctrl+X` / `⌘X`. */
export function KeyHint({ id }: { id: ShortcutId }) {
  const { hint } = useKeyLabels()
  return (
    <Text size="xs" c="dimmed" component="span">
      {hint(id)}
    </Text>
  )
}

const GROUPS = ['General', 'Selection'] as const

export function ShortcutsDialog({
  opened,
  onClose,
}: {
  opened: boolean
  onClose: () => void
}) {
  const { keys } = useKeyLabels()
  const ids = Object.keys(SHORTCUTS) as Array<ShortcutId>

  const keyCombo = (id: ShortcutId) => (
    <Group gap={4} wrap="nowrap" justify="flex-end">
      {keys(id).map((k, i) => (
        <Kbd key={i} size="sm">
          {k}
        </Kbd>
      ))}
    </Group>
  )

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="Keyboard shortcuts"
      size="xl"
      centered
    >
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xl">
        {GROUPS.map((group) => (
          <Stack key={group} gap={4}>
            <Text size="sm" fw={600} c="dimmed">
              {group}
            </Text>
            <Table verticalSpacing={6} withRowBorders={false}>
              <Table.Tbody>
                {ids
                  .filter((id) => SHORTCUTS[id].group === group)
                  .map((id) => (
                    <Table.Tr key={id}>
                      <Table.Td>
                        <Text size="sm">{SHORTCUTS[id].label}</Text>
                      </Table.Td>
                      <Table.Td>{keyCombo(id)}</Table.Td>
                    </Table.Tr>
                  ))}
              </Table.Tbody>
            </Table>
          </Stack>
        ))}
      </SimpleGrid>
      <Stack gap={4} mt="lg">
        <Text size="sm" fw={600} c="dimmed">
          Mouse
        </Text>
        <Table verticalSpacing={6} withRowBorders={false}>
          <Table.Tbody>
            {MOUSE_GESTURES.map((g) => (
              <Table.Tr key={g.gesture}>
                <Table.Td>
                  <Text size="sm">{g.gesture}</Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm" c="dimmed" ta="right">
                    {g.label}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Stack>
    </Modal>
  )
}
