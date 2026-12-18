import { Check, ChevronsUpDown, Loader2, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { inputTriggerStyles } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAddTag, useTags } from "@/lib/queries/useTags";
import { cn } from "@/lib/utils";

type TagSelectorProps = {
  value?: number[];
  onChange: (value: number[]) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
};

export function TagSelector({
  value = [],
  onChange,
  disabled,
  placeholder = "Select tags",
  className,
}: TagSelectorProps) {
  const { data: tags, isLoading } = useTags();
  const { mutateAsync: addTag, isPending: isCreating } = useAddTag();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  // Several new tags can be on their way at once, each adds to what is picked by then.
  const picked = useRef(value);
  useEffect(() => {
    picked.current = value;
  }, [value]);
  const change = (ids: number[]) => {
    picked.current = ids;
    onChange(ids);
  };

  const selectedTags = (tags ?? []).filter((tag) => value.includes(tag.id));

  const trimmedSearch = search.trim();
  const canCreate =
    trimmedSearch.length > 0 &&
    !tags?.some((tag) => tag.name.toLowerCase() === trimmedSearch.toLowerCase());

  const toggleTag = (tagId: number) => {
    const ids = picked.current;
    change(ids.includes(tagId) ? ids.filter((id) => id !== tagId) : [...ids, tagId]);
  };

  const handleCreateTag = async () => {
    if (!trimmedSearch) return;
    setSearch("");
    try {
      const tag = await addTag({ name: trimmedSearch });
      change([...picked.current, tag.id]);
    } catch {
      // The message is already on screen, give the name back to try again.
      setSearch((typed) => typed || trimmedSearch);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-label={`Tags: ${selectedTags.map((tag) => tag.name).join(", ") || placeholder}`}
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            inputTriggerStyles,
            "h-auto min-h-10 font-normal hover:bg-card hover:text-foreground",
            className,
          )}
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-left">
            {selectedTags.length > 0 ? (
              selectedTags.map((tag) => (
                <Badge
                  key={tag.id}
                  variant="secondary"
                  className="gap-1 font-normal"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    toggleTag(tag.id);
                  }}
                >
                  {tag.name}
                  <X className="size-3 opacity-60" />
                </Badge>
              ))
            ) : (
              <span className="text-muted-foreground">{placeholder}</span>
            )}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="max-h-[min(400px,80vh)] w-(--radix-popover-trigger-width) p-0"
        align="start"
      >
        <Command shouldFilter>
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder="Search tags..."
            disabled={disabled}
          />
          <CommandList className="max-h-[300px] overflow-x-hidden overflow-y-auto">
            <CommandEmpty className="text-muted-foreground p-4 text-center text-sm">
              {canCreate ? null : "No tags found."}
            </CommandEmpty>
            <CommandGroup>
              {isLoading ? (
                <CommandItem disabled>Loading tags...</CommandItem>
              ) : (
                tags?.map((tag) => {
                  const selected = value.includes(tag.id);
                  return (
                    <CommandItem key={tag.id} value={tag.name} onSelect={() => toggleTag(tag.id)}>
                      <Check
                        className={cn("mr-2 h-4 w-4", selected ? "opacity-100" : "opacity-0")}
                      />
                      <span className="truncate">{tag.name}</span>
                    </CommandItem>
                  );
                })
              )}
            </CommandGroup>
            {canCreate && (
              <CommandGroup forceMount>
                <CommandItem
                  forceMount
                  value={`create-${trimmedSearch}`}
                  onSelect={handleCreateTag}
                >
                  {isCreating ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <Plus className="text-muted-foreground mr-2 size-4" />
                  )}
                  Add “{trimmedSearch}”
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
