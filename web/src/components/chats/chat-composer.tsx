'use client'

import { useRef, useState } from 'react'
import { ArrowUpIcon, PlusIcon } from '@phosphor-icons/react'
import { Camera, Document, Map as MapIcon, PictureFrame } from 'iconsax-reactjs'
import { Button, Input, Spinner, showNotificationToast } from '@/components/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { getCurrentBrowserLocation } from '@/lib/utils/current-location'
import {
  CHAT_MESSAGE_MAX,
  CHAT_UPLOAD_MAX_BYTES,
  useSendChatMessage,
  useUploadChatAttachment,
} from '@/services/chats'

const FILE_TYPES =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,application/pdf,text/plain,text/csv'

const MENU = [
  { label: 'Photos', Icon: PictureFrame },
  { label: 'Camera', Icon: Camera },
  { label: 'Location', Icon: MapIcon },
  { label: 'Files', Icon: Document },
] as const

type MenuOption = (typeof MENU)[number]['label']

const apiMessage = (error: unknown) => {
  const message = (error as { response?: { data?: { message?: string | string[] } } })
    ?.response?.data?.message
  return Array.isArray(message) ? message[0] : message
}

const showError = (error: unknown, fallback: string) =>
  showNotificationToast({ message: apiMessage(error) || fallback, mode: 'error' })

/** "Send a message", with + for photos, the camera, a location and files. */
export function ChatComposer({ chatId }: { chatId: string }) {
  const [text, setText] = useState('')
  const [locating, setLocating] = useState(false)
  const photosRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const filesRef = useRef<HTMLInputElement>(null)
  const send = useSendChatMessage(chatId)
  const upload = useUploadChatAttachment(chatId)
  const trimmed = text.trim()
  const busy = send.isPending || upload.isPending || locating

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!trimmed || send.isPending) return
    send.mutate(
      { type: 'text', text: trimmed },
      {
        onSuccess: () => setText(''),
        onError: (error) => showError(error, 'Could not send your message. Try again.'),
      },
    )
  }

  // Sends each picked file in turn, skipping any that are too big.
  const handleFiles = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    for (const file of files) {
      if (file.size > CHAT_UPLOAD_MAX_BYTES) {
        showNotificationToast({ message: `${file.name} is over 10 MB`, mode: 'error' })
        continue
      }
      try {
        await upload.mutateAsync(file)
      } catch (error) {
        showError(error, `Could not send ${file.name}. Try again.`)
      }
    }
  }

  const shareLocation = async () => {
    setLocating(true)
    try {
      const { latitude, longitude } = await getCurrentBrowserLocation()
      await send.mutateAsync({ type: 'location', latitude, longitude })
    } catch (error) {
      const denied = (error as GeolocationPositionError)?.code === 1
      showError(
        denied ? undefined : error,
        denied
          ? 'Allow location access to share where you are'
          : 'Could not share your location. Try again.',
      )
    } finally {
      setLocating(false)
    }
  }

  const pick = (option: MenuOption) => {
    if (option === 'Photos') photosRef.current?.click()
    else if (option === 'Camera') cameraRef.current?.click()
    else if (option === 'Files') filesRef.current?.click()
    else void shareLocation()
  }

  return (
    <form onSubmit={handleSubmit} className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex h-9 items-center gap-1 rounded-[20px] border-2 border-white bg-white p-0.5 shadow-[0px_4px_8px_0px_#0000000A]">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={busy}
              aria-label="Send a photo, location or file"
              className="size-7 rounded-full text-black hover:bg-transparent hover:text-black"
            >
              {upload.isPending || locating ? <Spinner /> : <PlusIcon size={20} className="size-5" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="start"
            sideOffset={16}
            alignOffset={-4}
            className="flex w-40 min-w-0 flex-col gap-1 rounded-[12px] border-2 border-white bg-white p-0.5 shadow-[0px_4px_8px_0px_#0000000A]"
          >
            {MENU.map(({ label, Icon }) => (
              <DropdownMenuItem
                key={label}
                onSelect={() => pick(label)}
                className="h-9 gap-1 rounded-[8px] p-1 text-[16px] leading-6 font-medium text-black focus:bg-[#F3F4F6] focus:text-black"
              >
                <span className="flex size-7 items-center justify-center">
                  <Icon size={20} color="#000000" variant="Linear" />
                </span>
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={CHAT_MESSAGE_MAX}
          placeholder="Send a message"
          aria-label="Send a message"
          className="h-7 flex-1 border-0 bg-transparent px-0 text-[16px] leading-6 font-medium shadow-none placeholder:text-black/40 focus-visible:ring-0 md:text-[16px]"
        />

        <Button
          type="submit"
          size="icon-sm"
          disabled={!trimmed || send.isPending}
          aria-label="Send"
          className="size-7 rounded-full bg-[#26B2FF] text-white shadow-[0px_4px_8px_0px_#0000000A] hover:bg-[#26B2FF] disabled:opacity-100"
        >
          {send.isPending ? <Spinner /> : <ArrowUpIcon size={16} weight="bold" className="size-4" />}
        </Button>
      </div>

      {/* The menu opens these pickers; they're never shown. */}
      <Input ref={photosRef} type="file" accept="image/*" multiple hidden onChange={handleFiles} />
      <Input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={handleFiles}
      />
      <Input ref={filesRef} type="file" accept={FILE_TYPES} multiple hidden onChange={handleFiles} />
    </form>
  )
}
