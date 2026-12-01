import { Button, Group, Modal, TextInput } from '@mantine/core'
import { useEffect, useRef, useState } from 'react'
import { errorMessage } from '#/lib/errors'

export function NameDialog({
  opened,
  title,
  label,
  initialValue,
  submitLabel,
  selectBaseName = false,
  onClose,
  onSubmit,
}: {
  opened: boolean
  title: string
  label: string
  initialValue: string
  submitLabel: string
  /** select only the part before the extension (for file renames) */
  selectBaseName?: boolean
  onClose: () => void
  onSubmit: (value: string) => Promise<void>
}) {
  const [value, setValue] = useState(initialValue)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!opened) return
    setValue(initialValue)
    setError(null)
    setLoading(false)
    // select after the modal transition has mounted the input
    const t = setTimeout(() => {
      const el = inputRef.current
      if (!el) return
      el.focus()
      const dot = initialValue.lastIndexOf('.')
      el.setSelectionRange(
        0,
        selectBaseName && dot > 0 ? dot : initialValue.length,
      )
    }, 50)
    return () => clearTimeout(t)
  }, [opened, initialValue, selectBaseName])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const v = value.trim()
    if (!v) return setError('Name is required')
    if (/[/\\]/.test(v)) return setError('Name cannot contain / or \\')
    setLoading(true)
    try {
      await onSubmit(v)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
      setLoading(false)
    }
  }

  return (
    <Modal opened={opened} onClose={onClose} title={title} centered>
      <form onSubmit={submit}>
        <TextInput
          ref={inputRef}
          label={label}
          value={value}
          onChange={(e) => setValue(e.currentTarget.value)}
          error={error}
          data-autofocus
        />
        <Group justify="flex-end" mt="lg">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={loading}>
            {submitLabel}
          </Button>
        </Group>
      </form>
    </Modal>
  )
}
