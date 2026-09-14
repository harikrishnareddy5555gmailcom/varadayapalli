import React from "react";
import { formatDistanceToNow } from "date-fns";
import {
  Heart,
  MessageCircle,
  Trash2,
  Download,
  Star,
  Play
} from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { downloadFile } from "@/lib/download";

interface Memory {
  id: string;
  caption: string | null;
  image_urls: string[];
  location_tag: string | null;
  created_at: string;
  author_id: string;
  is_featured: boolean;
  profiles: {
    full_name: string;
    avatar_url: string | null;
  } | null;
}

interface Props {
  memory: Memory;
  currentUserId?: string;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  onDelete: (id: string) => void;
  onLike: (id: string) => void;
  onFeature: (id: string) => void;
  onOpenComments: (memory: Memory) => void;
}

function isVideo(url: string) {
  if (!url) return false;
  return url.includes('/video/upload/') || url.includes('/video/') || /\.(mp4|mov|webm|ogg|m4v|mkv|avi|3gp)(\?|$)/i.test(url);
}

export default function MemoryCard({
  memory,
  currentUserId,
  isAdmin,
  isSuperAdmin,
  onDelete,
  onLike,
  onFeature,
  onOpenComments
}: Props) {
  const canDelete = memory.author_id === currentUserId || isAdmin;

  return (
    <div className="vcp-card p-4">

      {/* Author */}

      <div className="flex items-center justify-between mb-3">

        <div className="flex items-center gap-2">

          <Avatar className="w-9 h-9">

            <AvatarImage src={memory.profiles?.avatar_url ?? ""} />

            <AvatarFallback className="bg-primary/15 text-primary font-bold text-sm">
              {memory.profiles?.full_name?.charAt(0)?.toUpperCase() ?? "U"}
            </AvatarFallback>

          </Avatar>

          <div>

            <p className="font-semibold text-sm text-foreground">
              {memory.profiles?.full_name ?? "Unknown"}
            </p>

            <p className="text-xs text-muted-foreground">
              {formatDistanceToNow(new Date(memory.created_at), {
                addSuffix: true
              })}
            </p>

          </div>

        </div>

        {canDelete && (
          <button
            onClick={() => onDelete(memory.id)}
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 size={16} />
          </button>
        )}

      </div>

      {/* Caption */}

      {memory.caption && (
        <p className="text-sm text-foreground mb-3">{memory.caption}</p>
      )}

      {/* Media Gallery */}

      {memory.image_urls?.length > 0 && (
        <div
          className={cn(
            "rounded-xl overflow-hidden",
            memory.image_urls.length === 1 && "aspect-video",
            memory.image_urls.length === 2 && "grid grid-cols-2 gap-1",
            memory.image_urls.length >= 3 && "grid grid-cols-3 gap-1"
          )}
        >

          {memory.image_urls.map((url, i) => (

            <div
              key={i}
              className={cn(
                "relative overflow-hidden cursor-pointer group",
                memory.image_urls.length === 1 ? "h-full" : "h-40",
                "bg-muted"
              )}
            >

              {isVideo(url) ? (

                <div className="relative w-full h-full">

                  <video
                    src={url}
                    className="w-full h-full object-cover opacity-70"
                    muted
                    preload="metadata"
                  />

                  <div className="absolute inset-0 flex items-center justify-center">

                    <div className="w-10 h-10 bg-white/90 rounded-full flex items-center justify-center shadow">

                      <Play size={18} className="text-black ml-0.5" />

                    </div>

                  </div>

                </div>

              ) : (

                <img
                  src={url}
                  className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                  loading="lazy"
                />

              )}

            </div>

          ))}

        </div>
      )}

      {/* Actions */}

      <div className="flex items-center gap-4 mt-3 text-sm">

        <button
          onClick={() => onLike(memory.id)}
          className="flex items-center gap-1 text-muted-foreground hover:text-primary"
        >

          <Heart size={16} />
          <span>Like</span>

        </button>

        <button
          onClick={() => onOpenComments(memory)}
          className="flex items-center gap-1 text-muted-foreground hover:text-primary"
        >

          <MessageCircle size={16} />
          <span>Comment</span>

        </button>

        {memory.image_urls?.length > 0 && (
          <button
            type="button"
            onClick={() => downloadFile(memory.image_urls[0], `memory-${memory.id}.jpg`)}
            className="flex items-center gap-1 text-muted-foreground hover:text-primary"
          >

            <Download size={16} />
            <span>Download</span>

          </button>
        )}

        {(isAdmin || isSuperAdmin) && !memory.is_featured && (

          <button
            onClick={() => onFeature(memory.id)}
            className="flex items-center gap-1 text-yellow-600 hover:text-yellow-700"
          >

            <Star size={16} />
            <span>Feature</span>

          </button>

        )}

      </div>

    </div>
  );
}
