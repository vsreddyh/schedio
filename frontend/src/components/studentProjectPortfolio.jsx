import React, { useState, useEffect } from "react";
import axios from "axios";
import {
  ArrowLeft,
  Link2,
  Check,
  FolderOpen,
  Heart,
  MessageSquare,
  MoreVertical,
  Send,
  Trash2,
  Eye,
  CalendarDays,
  RotateCcw,
} from "lucide-react";
import { PageHeader } from "./brand";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Input } from "./ui/input";
import { Avatar, AvatarImage, AvatarFallback } from "./ui/avatar";
import { Separator } from "./ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { Skeleton } from "./ui/skeleton";
import { EmptyState } from "./ui/empty-state";
import { useCoverStatus } from "./ui/cover-status";
import {

  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { BACKEND_URL } from "../lib/backend";

export default function StudentProjectProfile({ dis, ...props }) {
  const projid = props.studata;
  const [photolist, setphotolist] = useState([]);
  const [comments, setcomments] = useState([]);
  const [skills, setskills] = useState([]);
  const [students, setstudents] = useState([]);
  const [showCopyMessage, setShowCopyMessage] = useState(false);
  const [commentdata, setcommentdata] = useState("");
  const [like, setLike] = useState(0);
  const [key, setKey] = useState(0);
  const [studid, setstudid] = useState("");
  const [projdata, setprojdata] = useState(null);
  const [loading, setLoading] = useState(true);
  // Detail fetch failure (network/5xx, unknown id): unlike the deep-link
  // path (which keeps the URL + retry banner in HomeComponents), a direct
  // state-open with a dead fetch would strand the view on skeletons (#181),
  // so surface an error with retry instead.
  const [loadError, setLoadError] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);

  const exit = async () => {
    dis();
  };
  const share = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/main/${projid}`
      );
      setShowCopyMessage(true);
    } catch (err) {
      console.error("Failed to copy: ", err);
    }
  };
  const handlecomment = async (event) => {
    setcommentdata(event.target.value);
  };
  const AddComment = async (event) => {
    event.preventDefault();
    await axios.post(`${BACKEND_URL}/en/addcomment`, {
      commentdata,
      projid,
    });
    setcommentdata("");
    fetchData();
  };
  const getstudentdetails = async () => {
    const response = await axios.get(
      `${BACKEND_URL}/en/getstudentdetails`
    );
    setstudid(response.data._id);
  };
  const deletecomment = async (index, id) => {
    const response = await axios.post(
      `${BACKEND_URL}/en/delcomment`,
      { index, id }
    );
    if (response.data === "success") {
      fetchData();
    }
    setPendingDelete(null);
  };
  const transformdate = (date) => {
    const dateObj = new Date(date);
    const day = dateObj.getDate();
    const monthNames = [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    const month = monthNames[dateObj.getMonth()];
    const year = dateObj.getFullYear();

    let dayWithSuffix;
    if (day === 11 || day === 12 || day === 13) {
      dayWithSuffix = day + "th";
    } else {
      switch (day % 10) {
        case 1: dayWithSuffix = day + "st"; break;
        case 2: dayWithSuffix = day + "nd"; break;
        case 3: dayWithSuffix = day + "rd"; break;
        default: dayWithSuffix = day + "th";
      }
    }
    return `${dayWithSuffix} ${month} ${year}`;
  };
  const handlelike = async () => {
    try {
      if (like === 1) {
        const response = await axios.post(
          `${BACKEND_URL}/en/removelike`,
          { data: projid }
        );
        if (response.data === "success") {
          setLike(0);
          // Refresh the authoritative count: a no-op success (already
          // unliked elsewhere) must not move the displayed number.
          await fetchData();
        }
      } else {
        const response = await axios.post(
          `${BACKEND_URL}/en/addlike`,
          { data: projid }
        );
        if (response.data === "success") {
          setLike(1);
          // Refresh the authoritative count (see above).
          await fetchData();
        }
      }
    } catch (error) {
      console.error("Error updating like:", error);
    }
  };

  useEffect(() => {
    const checklike = async () => {
      try {
        const response = await axios.post(
          `${BACKEND_URL}/en/checklike`,
          { data: projid }
        );
        setLike(response.data);
      } catch (error) {
        console.error("Error fetching like count:", error);
      }
    };
    checklike();
  }, [projid]);

  const handleFile = (data) => {
    window.open(`/showFiles/${data}`, "_blank");
  };

  const fetchData = async () => {
    try {
      const response = await axios.post(
        `${BACKEND_URL}/en/getprojectdata`,
        { data: projid }
      );
      setprojdata(response.data);
      setphotolist(response.data.photos || []);
      setcomments(response.data.Comments || []);
      setskills(response.data.Skills || []);
      setstudents(response.data.Students || []);
      setKey(response.data.Likes);
      setLoadError(false);
    } catch (error) {
      console.error("Error fetching project data:", error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };
  const retryLoad = () => {
    setLoadError(false);
    setLoading(true);
    getstudentdetails();
    fetchData();
  };
  useEffect(() => {
    setLoadError(false);
    setLoading(true);
    getstudentdetails();
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projid]);

  const cover = projdata?.photo
    ? `${BACKEND_URL}/en/image/${projdata.photo}`
    : null;
  // Watchdog for stalled cover streams (see useCoverStatus): without it a
  // hanging <img> leaves a blank hero instead of the initials fallback.
  const { showCover, markCoverLoaded, markCoverFailed } =
    useCoverStatus(cover);

  const stats = [
    { icon: Heart, label: "Likes", value: key },
    { icon: MessageSquare, label: "Comments", value: comments.length },
    { icon: Eye, label: "Media", value: photolist.length },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Project portfolio"
        title={projdata?.Project_Name || "Project"}
        description={
          projdata
            ? `${projdata.College || ""} · Posted ${transformdate(new Date(projdata.Date))}`
            : "Loading project details…"
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exit} className="rounded-full">
              <ArrowLeft className="h-4 w-4" />
              Go Back
            </Button>
            <Button onClick={handlelike} size="sm" variant={like === 1 ? "secondary" : "default"} className="rounded-full" aria-label="Like project">
              <Heart className={`h-4 w-4 ${like === 1 ? "fill-destructive text-destructive" : ""}`} />
              {like === 1 ? "Liked" : "Like"}
            </Button>
            <Button variant="outline" size="sm" onClick={share} className="rounded-full">
              {showCopyMessage ? (
                <Check className="h-4 w-4" />
              ) : (
                <Link2 className="h-4 w-4" />
              )}
              {showCopyMessage ? "Link Copied" : "Copy Link"}
            </Button>
          </>
        }
      />

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="aspect-video w-full rounded-2xl" />
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-4 w-full" />
        </div>
      ) : loadError || !projdata ? (
        <EmptyState
          title="Couldn't load this project"
          description="Check your connection and try again, or go back to the feed."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" onClick={retryLoad} className="rounded-full">
                <RotateCcw className="h-4 w-4" />
                Try again
              </Button>
              <Button size="sm" variant="outline" onClick={exit} className="rounded-full">
                <ArrowLeft className="h-4 w-4" />
                Go back
              </Button>
            </div>
          }
        />
      ) : (
        <>
          {/* Hero header */}
          <Card className="overflow-hidden rounded-2xl">
            <div className="bg-brand-gradient relative aspect-[21/9] w-full overflow-hidden sm:aspect-[21/7]">
              {showCover ? (
                <img
                  src={cover}
                  alt={projdata.Project_Name}
                  className="h-full w-full object-cover"
                  onLoad={markCoverLoaded}
                  onError={markCoverFailed}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <span className="font-display text-5xl font-bold text-white">
                    {(projdata.Project_Name || "P").slice(0, 2).toUpperCase()}
                  </span>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-background/85 via-background/20 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-6">
                <div className="flex items-center gap-3">
                  <Avatar className="h-12 w-12 border-2 border-background shadow">
                    {showCover ? <AvatarImage src={cover} alt={projdata.Project_Name} /> : null}
                    <AvatarFallback className="font-bold">
                      {(projdata.Project_Name || "P").slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <h2 className="font-display truncate text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                      {projdata.Project_Name}
                    </h2>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground sm:text-sm">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {projdata.College} · {transformdate(new Date(projdata.Date))}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {projdata.Domain && <Badge variant="secondary">{projdata.Domain}</Badge>}
                  <Badge variant="outline">{key} likes</Badge>
                </div>
              </div>
            </div>
            <CardContent className="grid grid-cols-3 gap-2 p-4 sm:p-5">
              {stats.map((s) => (
                <div key={s.label} className="flex items-center gap-2.5 rounded-xl bg-muted/40 px-3 py-2.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-card ring-1 ring-border/60">
                    <s.icon className="h-4 w-4 text-primary" />
                  </span>
                  <span className="min-w-0">
                    <span className="font-display block text-base font-bold leading-none">{s.value}</span>
                    <span className="block truncate text-xs text-muted-foreground">{s.label}</span>
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Tabs defaultValue="overview" className="w-full">
            <TabsList className="grid w-full max-w-md grid-cols-3 rounded-full">
              <TabsTrigger value="overview" className="rounded-full">Overview</TabsTrigger>
              <TabsTrigger value="files" className="rounded-full">Files</TabsTrigger>
              <TabsTrigger value="comments" className="rounded-full">
                Comments{comments.length > 0 ? ` (${comments.length})` : ""}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-4 pt-4">
              <Card className="overflow-hidden rounded-2xl">
                <div className="aspect-video w-full bg-muted">
                  {projdata.Video ? (
                    <>
                      <video
                        className="h-full w-full"
                        src={`${BACKEND_URL}/en/image/${projdata.Video}`}
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                          const fallback = e.currentTarget.nextElementSibling;
                          if (fallback) fallback.style.display = "";
                        }}
                        controls
                      />
                      <img
                        src="/Plogo.png"
                        alt="Project video unavailable"
                        style={{ display: "none" }}
                        className="h-full w-full object-contain"
                      />
                    </>
                  ) : showCover ? (
                    <img src={cover} alt={projdata.Project_Name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="bg-brand-gradient flex h-full w-full items-center justify-center text-white">
                      <span className="font-display text-4xl font-bold">
                        {(projdata.Project_Name || "P").slice(0, 2).toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>
                {photolist.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-3">
                    {photolist.map((photo, index) => (
                      <img
                        key={index}
                        src={`${BACKEND_URL}/en/image/${photo}`}
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = "/Plogo.png";
                        }}
                        alt={`Project screenshot ${index + 1}`}
                        className="aspect-video w-full rounded-xl border border-border/60 object-cover"
                      />
                    ))}
                  </div>
                )}
              </Card>

              <Card className="rounded-2xl">
                <CardHeader className="flex flex-row items-center gap-3 space-y-0">
                  <Avatar className="h-11 w-11 ring-2 ring-primary/15">
                    {showCover ? <AvatarImage src={cover} alt={projdata.Project_Name} /> : null}
                    <AvatarFallback>
                      {(projdata.Project_Name || "P").slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <CardTitle className="truncate text-lg">{projdata.Project_Name}</CardTitle>
                    <p className="text-sm text-muted-foreground">{projdata.College}</p>
                  </div>
                  <div className="ml-auto flex items-center gap-1">
                    <span className="grid h-8 w-8 place-items-center" aria-hidden="true">
                      <Heart
                        className={`h-4 w-4 ${like === 1 ? "fill-destructive text-destructive" : "text-muted-foreground"}`}
                      />
                    </span>
                    <span className="text-sm text-muted-foreground">{key} Likes</span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm leading-relaxed">{projdata.Description}</p>
                  <Separator />
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">Domain:</span>
                    <Badge variant="secondary">{projdata.Domain}</Badge>
                  </div>
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Technologies used</p>
                    <div className="flex flex-wrap gap-1.5">
                      {skills.map((skill, index) => (
                        <Badge key={index} variant="outline">
                          {skill}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  {students.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-sm font-medium">Students worked</p>
                      <div className="flex flex-wrap gap-1.5">
                        {students.map((student, index) => (
                          <Badge key={index} variant="secondary">
                            {student.stuname}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="files" className="pt-4">
              <Card className="rounded-2xl">
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-display text-sm font-semibold">Project files</p>
                    <p className="text-sm text-muted-foreground">Browse the repository snapshot for this build.</p>
                  </div>
                  <Button
                    variant="outline"
                    className="rounded-full"
                    onClick={() =>
                      handleFile(projdata.File ? projdata.File : "65e557edd218d5da2e19a9de")
                    }
                  >
                    <FolderOpen className="h-4 w-4" />
                    Open project folder
                  </Button>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="comments" className="pt-4">
              <Card className="rounded-2xl">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <MessageSquare className="h-4 w-4 text-primary" />
                    {comments.length} comments
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Card className="border-border/60 bg-muted/30">
                    <CardContent className="p-3">
                      <form onSubmit={AddComment} className="flex gap-2">
                        <Input
                          type="text"
                          placeholder="Write a comment…"
                          value={commentdata}
                          onChange={handlecomment}
                          required
                          className="rounded-full bg-card"
                        />
                        <Button type="submit" className="rounded-full">
                          <Send className="h-4 w-4" />
                          Submit
                        </Button>
                      </form>
                    </CardContent>
                  </Card>
                  <Separator />
                  {comments.length === 0 ? (
                    <EmptyState
                      title="No comments yet"
                      description="Be the first to share your thoughts on this project."
                    />
                  ) : (
                    <ul className="space-y-4">
                      {comments.map((comment, index) => (
                        <li key={index} className="flex gap-3">
                          <Avatar className="h-8 w-8 shrink-0">
                            <AvatarImage
                              src={`${BACKEND_URL}/en/commentimage/${comment.id}`}
                              alt={comment.studentname}
                            />
                            <AvatarFallback>
                              {(comment.studentname || "?").slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-medium">
                                {comment.studentname}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {transformdate(new Date(comment.Date))}
                              </span>
                              {String(comment.id) === String(studid) && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="ml-auto h-7 w-7 rounded-full"
                                  onClick={() => setPendingDelete({ index, id: projdata._id })}
                                  aria-label="Delete comment"
                                >
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                            <p className="mt-0.5 text-sm text-muted-foreground">{comment.comment}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </>
      )}

      <Dialog open={!!pendingDelete} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete comment?</DialogTitle>
            <DialogDescription>
              This will permanently remove your comment. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingDelete(null)} className="rounded-full">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => pendingDelete && deletecomment(pendingDelete.index, pendingDelete.id)}
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
