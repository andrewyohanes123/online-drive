import { Affix, Text, Transition } from '@mantine/core'
import { IconTrash } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { endDrag, getDrag, isEntryDrag, useDragState } from '#/lib/dnd'
import { itemsLabel } from '#/lib/drive-ops'
import type { DriveEntry } from '#/lib/types'

/**
 * Floating delete target that slides in while entries are being dragged. Dropping hands
 * the entries to `onDrop` (which asks for confirmation — deletes are permanent).
 */
export function TrashDrop({
  onDrop,
}: {
  onDrop: (entries: Array<DriveEntry>) => void
}) {
  const drag = useDragState()
  const [over, setOver] = useState(false)

  useEffect(() => {
    if (!drag) setOver(false)
  }, [drag])

  const accept = (event: React.DragEvent) => {
    if (!isEntryDrag(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setOver(true)
  }

  return (
    <Affix
      position={{ bottom: 24, left: '50%' }}
      style={{ transform: 'translateX(-50%)' }}
      zIndex={195}
    >
      <Transition mounted={!!drag} transition="slide-up" duration={150}>
        {(styles) => (
          // the transition owns this wrapper's transform; the hover scale is on the inner box
          <div style={styles}>
            <div
              className="trash-drop"
              data-over={over || undefined}
              onDragEnter={accept}
              onDragOver={accept}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setOver(false)
                }
              }}
              onDrop={(e) => {
                const current = getDrag()
                if (!current || !isEntryDrag(e)) return
                e.preventDefault()
                setOver(false)
                endDrag()
                onDrop(current.entries)
              }}
            >
              <IconTrash size={22} />
              <Text size="sm" fw={600}>
                {over && drag
                  ? `Delete ${itemsLabel(drag.paths)}`
                  : 'Drop here to delete'}
              </Text>
            </div>
          </div>
        )}
      </Transition>
    </Affix>
  )
}
