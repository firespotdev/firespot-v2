'use client'

import { cn } from '@/lib/utils'
import type {
  Product,
  ProductOptionValue,
} from '@/services/products/productsApi'

interface ItemOptionPickerProps {
  product: Product
  selected: Record<string, ProductOptionValue>
  isValueAvailable: (optionId: string, valueId: string) => boolean
  onSelect: (optionId: string, value: ProductOptionValue) => void
}

/** One row of choices per option (Size, Colour); unsellable values greyed. */
export function ItemOptionPicker({
  product,
  selected,
  isValueAvailable,
  onSelect,
}: ItemOptionPickerProps) {
  return (
    <div className="space-y-4">
      {product.options.map((option) => (
        <fieldset key={option.id}>
          <legend className="mb-2 text-[12px] leading-4 font-medium text-[#545F6C]">
            {option.name}
          </legend>
          <div className="flex flex-wrap gap-2">
            {option.values.map((value) => {
              const isSelected = selected[option.id]?.id === value.id
              const isAvailable = isValueAvailable(option.id, value.id)
              return (
                <button
                  key={value.id}
                  type="button"
                  disabled={!isAvailable}
                  aria-pressed={isSelected}
                  onClick={() => onSelect(option.id, value)}
                  className={cn(
                    'min-h-11 rounded-lg border px-4 text-[14px] transition-colors',
                    isSelected
                      ? 'border-black bg-[#F9FAFB] font-bold text-[#111827]'
                      : isAvailable
                        ? 'border-[#DDDDDD] bg-white font-medium text-[#111827]'
                        : 'cursor-not-allowed border-[#F6F6F6] bg-white font-medium text-[#D1D5DB]',
                  )}
                >
                  {value.value}
                </button>
              )
            })}
          </div>
        </fieldset>
      ))}
    </div>
  )
}
