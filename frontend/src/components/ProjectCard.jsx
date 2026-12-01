import React from "react";
import { Heart, MessageSquare, Share2, Check, AlertTriangle, ArrowUpRight } from "lucide-react";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "./ui/avatar";
import { BACKEND_URL } from "../lib/backend";
import { useCoverStatus } from "./ui/cover-status";

function initialsOf(name = "") {
  const parts = String(name || "").trim().split(/\s+/);
  if (!parts[0]) return "P";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function ProjectCard({ projinfo, onOpen, onLike, liked = false }) {
  // Hooks must run unconditionally on every render, including when there is
  // nothing to show yet — the early return below comes after all of them.
  // Share-button feedback: idle | copied | failed. No toast system exists in
  // this repo, so the button itself flips to a transient confirmation.
  const [shareState, setShareState] = React.useState("idle");
  const shareTimer = React.useRef(null);
  React.useEffect(() => () => {
    if (shareTimer.current) clearTimeout(shareTimer.current);
  }, []);
  // Watchdog for stalled cover streams (see useCoverStatus): a hanging <img>
  // never fires onError, so without this the card keeps a blank cover.
  const pendingCover =
    projinfo && projinfo.photo
      ? `${BACKEND_URL}/en/image/${projinfo.photo}`
      : null;
  const { showCover, markCoverLoaded, markCoverFailed } =
    useCoverStatus(pendingCover);
  if (!projinfo) return null;
  const info = projinfo;
  const cover = pendingCover;
  const skills = Array.isArray(info.Skills) ? info.Skills : [];
  const likeCount = info.Likes ?? info.likes ?? 0;
  const commentCount = Array.isArray(info.Comments)
    ? info.Comments.length
    : info.commentCount ?? 0;
  const college = info.College || info.college || "";
  const date = info.Date ? new Date(info.Date).toLocaleDateString() : "";
  const flashShareState = (state) => {
    setShareState(state);
    if (shareTimer.current) clearTimeout(shareTimer.current);
    shareTimer.current = setTimeout(() => setShareState("idle"), 2000);
  };
  const copyLegacy = (text) => {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.setAttribute("readonly", "");
    textArea.style.position = "fixed";
    textArea.style.opacity = "0";
    document.body.appendChild(textArea);
    try {
      textArea.select();
      if (!document.execCommand("copy")) {
        throw new Error("legacy copy failed");
      }
    } finally {
      document.body.removeChild(textArea);
    }
  };
  const handleShare = async (e) => {
    e.stopPropagation();
    const id = info._id;
    if (!id) {
      flashShareState("failed");
      return;
    }
    const url = `${window.location.origin}/main/${id}`;
    // Single attempt per path: the async clipboard gets one legacy fallback
    // on failure; when the async API is absent there is only the one legacy
    // attempt (no double execCommand/focus steal for the same click).
    const hasAsyncClipboard = !!(
      navigator.clipboard && navigator.clipboard.writeText
    );
    try {
      if (hasAsyncClipboard) {
        try {
          await navigator.clipboard.writeText(url);
        } catch (asyncError) {
          copyLegacy(url);
        }
      } else {
        copyLegacy(url);
      }
      flashShareState("copied");
    } catch (error) {
      console.error("Copy failed:", error);
      flashShareState("failed");
    }
  };

  return (
    <Card className="card-lift group flex h-full flex-col overflow-hidden rounded-2xl">
      <div className="bg-brand-gradient relative aspect-video w-full overflow-hidden">
        {showCover ? (
          <img
            src={cover}
            alt=""
            loading="lazy"
            onLoad={markCoverLoaded}
            onError={markCoverFailed}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-white">
            <span className="font-display text-3xl font-bold tracking-tight">
              {initialsOf(info.Project_Name)}
            </span>
            <span className="max-w-[80%] truncate text-xs font-medium text-white/80">
              {info.Project_Name || "Untitled project"}
            </span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-background/20 to-transparent" />
      </div>
      <CardHeader className="space-y-2 pb-2">
        <div className="flex items-center gap-2.5">
          <Avatar className="h-8 w-8 ring-2 ring-primary/15">
            {showCover ? <AvatarImage src={cover} alt="" /> : null}
            <AvatarFallback className="text-[11px] font-bold">{initialsOf(info.Project_Name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <h3 className="font-display truncate text-[15px] font-semibold leading-tight">
              {info.Project_Name || "Untitled project"}
            </h3>
            {(college || date) && (
              <p className="truncate text-xs text-muted-foreground">
                {college}
                {college && date ? " · " : ""}
                {date}
              </p>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex-1 space-y-3 pb-2">
        {info.Description && (
          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{info.Description}</p>
        )}
        {skills.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {skills.slice(0, 4).map((skill) => (
              <Badge key={skill} variant="secondary" className="text-xs">
                #{skill}
              </Badge>
            ))}
            {skills.length > 4 && (
              <Badge variant="outline" className="text-xs">
                +{skills.length - 4} more
              </Badge>
            )}
          </div>
        )}
      </CardContent>
      <CardFooter className="flex items-center justify-between border-t border-border/60 px-4 py-2.5">
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Heart className={`h-3.5 w-3.5 ${liked ? "fill-destructive text-destructive" : ""}`} />
            {likeCount}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <MessageSquare className="h-3.5 w-3.5" />
            {commentCount}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {onLike && (
            <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); onLike(info); }} aria-label="Like project">
              <Heart className={`h-4 w-4 ${liked ? "fill-destructive text-destructive" : ""}`} />
              <span className="sr-only">Like</span>
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={handleShare}
            aria-label={shareState === "copied" ? "Link copied" : shareState === "failed" ? "Copy failed" : "Share project"}
            aria-live="polite"
            className="whitespace-nowrap"
          >
            {shareState === "copied" ? (
              <>
                <Check className="h-4 w-4 text-green-600 dark:text-green-400" />
                <span className="text-xs">Copied</span>
              </>
            ) : shareState === "failed" ? (
              <>
                <AlertTriangle className="h-4 w-4 text-destructive" />
                <span className="text-xs">Failed</span>
              </>
            ) : (
              <>
                <Share2 className="h-4 w-4" />
                <span className="sr-only">Share</span>
              </>
            )}
          </Button>
          {onOpen && (
            <Button variant="outline" size="sm" onClick={() => onOpen(info)}>
              Open
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </CardFooter>
    </Card>
  );
}
