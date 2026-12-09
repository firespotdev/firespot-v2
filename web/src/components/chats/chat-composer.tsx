'use client'

import { useRef, useState } from 'react'
import {
  ArrowUpIcon,
  CameraIcon,
  FileIcon,
  ImageSquareIcon,
  MapPinAreaIcon,
  PlusIcon,
} from '@phosphor-icons/react'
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
  { label: 'Photos', Icon: ImageSquareIcon },
  { label: 'Camera', Icon: CameraIcon },
  { label: 'Location', Icon: MapPinAreaIcon },
  { label: 'Files', Icon: FileIcon },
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
    <form
      onSubmit={handleSubmit}
      className="mx-3 mb-[max(0.625rem,env(safe-area-inset-bottom))] flex h-10 items-center gap-1 rounded-full bg-white pr-[5px] pl-2 shadow-[0px_4px_16px_0px_#0000000F]"
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={busy}
            aria-label="Send a photo, location or file"
            className="size-7 text-black hover:bg-transparent hover:text-black"
          >
            {upload.isPending || locating ? <Spinner /> : <PlusIcon size={20} className="size-5" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="start"
          sideOffset={9}
          alignOffset={-8}
          className="w-[163px] min-w-0 rounded-[16px] border-[#F1F1F1] bg-white p-1.5 shadow-[0px_8px_24px_0px_#00000014]"
        >
          {MENU.map(({ label, Icon }) => (
            <DropdownMenuItem
              key={label}
              onSelect={() => pick(label)}
              className="h-10 gap-2 rounded-[10px] px-2 text-[16px] text-black focus:bg-[#F1F2F4] [&_svg:not([class*='text-'])]:text-black"
            >
              <Icon size={20} className="size-5" />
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
        className="h-10 flex-1 border-0 bg-transparent px-1 text-[16px] shadow-none placeholder:text-[#9CA3AF] focus-visible:ring-0 md:text-[16px]"
      />

      <Button
        type="submit"
        size="icon-sm"
        disabled={!trimmed || send.isPending}
        aria-label="Send"
        className="size-[30px] bg-[#38B6FF] text-white hover:bg-[#38B6FF] disabled:opacity-100"
      >
        {send.isPending ? <Spinner /> : <ArrowUpIcon size={16} weight="bold" className="size-4" />}
      </Button>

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
