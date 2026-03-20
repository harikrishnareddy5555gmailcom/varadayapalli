// import React, { useState } from "react";
// import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
// import { formatDistanceToNow } from "date-fns";
// import { Loader2, Trash2, Send } from "lucide-react";

// import { supabase } from "@/services/supabaseService";
// import { useAuth } from "@/contexts/AuthContext";

// import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
// import { Button } from "@/components/ui/button";

// interface Comment {
//   id: string;
//   comment: string;
//   created_at: string;
//   user_id: string;
//   profiles: {
//     full_name: string;
//     avatar_url: string | null;
//   } | null;
// }

// interface Props {
//   memoryId: string;
//   isOpen: boolean;
//   onClose: () => void;
// }

// export default function CommentsModal({ memoryId, isOpen, onClose }: Props) {
//   const { user, role } = useAuth();
//   const qc = useQueryClient();

//   const [text, setText] = useState("");

//   const isAdmin = role === "admin" || role === "super_admin" || role === "moderator";

//   const { data: comments = [], isLoading } = useQuery({
//     queryKey: ["memory-comments", memoryId],
//     queryFn: async () => {
//       const { data, error } = await supabase
//         .from("memory_comments" as any)
//         .select("*, profiles(full_name, avatar_url)")
//         .eq("memory_id", memoryId)
//         .order("created_at", { ascending: true });

//       if (error) throw error;

//       return (data ?? []) as unknown as Comment[];
//     },
//     enabled: isOpen
//   });

//   const addComment = useMutation({
//     mutationFn: async () => {
//       if (!text.trim()) throw new Error("Write a comment");

//       const { error } = await supabase.from("memory_comments" as any).insert({
//         memory_id: memoryId,
//         user_id: user!.id,
//         comment: text
//       });

//       if (error) throw error;
//     },
//     onSuccess: () => {
//       setText("");
//       qc.invalidateQueries({ queryKey: ["memory-comments", memoryId] });
//     }
//   });

//   const deleteComment = useMutation({
//     mutationFn: async (id: string) => {
//       const { error } = await supabase
//         .from("memory_comments" as any)
//         .delete()
//         .eq("id", id);

//       if (error) throw error;
//     },
//     onSuccess: () => {
//       qc.invalidateQueries({ queryKey: ["memory-comments", memoryId] });
//     }
//   });

//   if (!isOpen) return null;

//   return (
//     <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40">

//       <div className="bg-background w-full sm:max-w-lg rounded-t-xl sm:rounded-xl shadow-lg flex flex-col max-h-[80vh]">

//         {/* Header */}

//         <div className="p-3 border-b font-semibold flex justify-between items-center">

//           Comments

//           <button onClick={onClose}>✕</button>

//         </div>

//         {/* Comments list */}

//         <div className="flex-1 overflow-y-auto p-3 space-y-3">

//           {isLoading ? (
//             <Loader2 className="animate-spin mx-auto" />
//           ) : comments.length === 0 ? (
//             <p className="text-center text-sm text-muted-foreground">
//               No comments yet
//             </p>
//           ) : (
//             comments.map((c) => {
//               const canDelete = c.user_id === user?.id || isAdmin;

//               return (
//                 <div key={c.id} className="flex gap-2 items-start">

//                   <Avatar className="w-8 h-8">

//                     <AvatarImage src={c.profiles?.avatar_url ?? ""} />

//                     <AvatarFallback>
//                       {c.profiles?.full_name?.charAt(0)}
//                     </AvatarFallback>

//                   </Avatar>

//                   <div className="flex-1">

//                     <div className="bg-muted rounded-lg px-3 py-2">

//                       <p className="text-xs font-semibold">
//                         {c.profiles?.full_name}
//                       </p>

//                       <p className="text-sm">{c.comment}</p>

//                     </div>

//                     <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">

//                       <span>
//                         {formatDistanceToNow(new Date(c.created_at), {
//                           addSuffix: true
//                         })}
//                       </span>

//                       {canDelete && (
//                         <button
//                           onClick={() => deleteComment.mutate(c.id)}
//                           className="flex items-center gap-1 hover:text-destructive"
//                         >
//                           <Trash2 size={12} /> Delete
//                         </button>
//                       )}

//                     </div>

//                   </div>

//                 </div>
//               );
//             })
//           )}

//         </div>

//         {/* Add comment */}

//         <div className="border-t p-3 flex gap-2">

//           <input
//             value={text}
//             onChange={(e) => setText(e.target.value)}
//             placeholder="Write a comment..."
//             className="flex-1 border rounded-lg px-3 py-2 text-sm"
//           />

//           <Button
//             size="sm"
//             onClick={() => addComment.mutate()}
//             disabled={addComment.isPending}
//           >
//             {addComment.isPending ? (
//               <Loader2 size={14} className="animate-spin" />
//             ) : (
//               <Send size={14} />
//             )}
//           </Button>

//         </div>

//       </div>

//     </div>
//   );
// }

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Loader2, Trash2, Send, MessageCircle, X } from "lucide-react";

import { supabase } from "@/services/supabaseService";
import { useAuth } from "@/contexts/AuthContext";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "sonner";

interface Comment {
  id: string;
  comment: string;
  created_at: string;
  user_id: string;
  profiles: { full_name: string; avatar_url: string | null } | null;
}

interface Props {
  memoryId: string;
  isOpen: boolean;
  onClose: () => void;
}

export default function CommentsModal({ memoryId, isOpen, onClose }: Props) {
  const { user, role } = useAuth();
  const qc = useQueryClient();
  const [text, setText] = useState("");

  const isAdmin =
    role === "admin" || role === "super_admin" || role === "moderator";

  const { data: comments = [], isLoading } = useQuery({
    queryKey: ["memory-comments", memoryId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("memory_comments")
        .select("*, profiles(full_name, avatar_url)")
        .eq("memory_id", memoryId)
        .order("created_at", { ascending: true });

      if (error) throw error;
      return (data ?? []) as Comment[];
    },
    enabled: isOpen,
  });

  const addComment = useMutation({
    mutationFn: async () => {
      if (!text.trim()) throw new Error("Write a comment first");
      const { error } = await (supabase as any).from("memory_comments").insert({
        memory_id: memoryId,
        user_id: user!.id,
        comment: text.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["memory-comments", memoryId] });
      qc.invalidateQueries({ queryKey: ["memories"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteComment = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any)
        .from("memory_comments")
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["memory-comments", memoryId] });
      qc.invalidateQueries({ queryKey: ["memories"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      addComment.mutate();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[80vh] sm:max-h-[70vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <MessageCircle size={18} className="text-blue-500" />
            <span className="font-bold text-gray-900">Comments</span>
            {comments.length > 0 && (
              <span className="bg-blue-100 text-blue-600 text-xs font-bold px-2 py-0.5 rounded-full">
                {comments.length}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center transition-colors"
          >
            <X size={14} className="text-gray-500" />
          </button>
        </div>

        {/* Comments list */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {isLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 size={24} className="animate-spin text-blue-400" />
            </div>
          ) : comments.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 gap-2">
              <MessageCircle size={32} className="text-gray-200" />
              <p className="text-sm text-gray-400 font-medium">
                No comments yet
              </p>
              <p className="text-xs text-gray-300">Be the first to comment!</p>
            </div>
          ) : (
            comments.map((c) => {
              const canDelete = c.user_id === user?.id || isAdmin;
              const initials =
                c.profiles?.full_name?.charAt(0)?.toUpperCase() ?? "U";

              return (
                <div key={c.id} className="flex gap-2.5 group">
                  <Avatar className="w-8 h-8 flex-shrink-0">
                    <AvatarImage src={c.profiles?.avatar_url ?? ""} />
                    <AvatarFallback className="bg-gradient-to-br from-blue-300 to-indigo-400 text-white text-xs font-bold">
                      {initials}
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0">
                    <div className="bg-gray-50 rounded-2xl rounded-tl-sm px-3.5 py-2.5 inline-block max-w-full">
                      <p className="text-xs font-bold text-gray-700 mb-0.5">
                        {c.profiles?.full_name ?? "User"}
                      </p>
                      <p className="text-sm text-gray-800 leading-relaxed break-words">
                        {c.comment}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 mt-1 ml-1">
                      <span className="text-[11px] text-gray-400">
                        {formatDistanceToNow(new Date(c.created_at), {
                          addSuffix: true,
                        })}
                      </span>
                      {canDelete && (
                        <button
                          onClick={() => deleteComment.mutate(c.id)}
                          disabled={deleteComment.isPending}
                          className="flex items-center gap-0.5 text-[11px] text-gray-400 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100"
                        >
                          <Trash2 size={11} />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Add comment input */}
        <div className="border-t border-gray-100 p-3 flex gap-2 items-center">
          <Avatar className="w-8 h-8 flex-shrink-0">
            <AvatarFallback className="bg-gradient-to-br from-orange-300 to-rose-400 text-white text-xs font-bold">
              {user?.email?.charAt(0)?.toUpperCase() ?? "U"}
            </AvatarFallback>
          </Avatar>

          <div className="flex-1 flex items-center gap-2 bg-gray-100 rounded-2xl px-3 py-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Add a comment… (Enter to send)"
              className="flex-1 bg-transparent text-sm text-gray-800 placeholder:text-gray-400 outline-none"
            />
            <button
              onClick={() => addComment.mutate()}
              disabled={addComment.isPending || !text.trim()}
              className="w-7 h-7 rounded-full bg-blue-500 hover:bg-blue-600 disabled:opacity-40 flex items-center justify-center transition-all flex-shrink-0"
            >
              {addComment.isPending ? (
                <Loader2 size={13} className="animate-spin text-white" />
              ) : (
                <Send size={13} className="text-white" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}