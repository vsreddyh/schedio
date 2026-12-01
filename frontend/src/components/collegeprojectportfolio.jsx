import React, { useState, useEffect } from "react";
import axios from "axios";
import {
  ArrowLeft,
  Copy,
  Check,
  FolderOpen,
  Heart,
  CalendarDays,
  Share2,
  Users,
  Cpu,
  FileText,
  PlayCircle,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "./ui/avatar";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "./ui/tabs";
import { Separator } from "./ui/separator";
import { Skeleton } from "./ui/skeleton";
import { PageHeader } from "./brand";
import { BACKEND_URL } from "../lib/backend";
import { SafeImage, SafeVideo } from "./ui/cover-status";

export default function StudentProjectProfile({ dis, studata, handlestuclick }) {
  const projid = studata;
  const [photolist, setPhotolist] = useState([]);
  const [projdata, setProjdata] = useState(null);
  const [showCopyMessage, setShowCopyMessage] = useState(false);
  const [skills, setskills] = useState([]);
  const [students, setstudents] = useState([]);
  const [, setKey] = useState(0);

  const exit = () => dis();

  const share = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/clgmain/${projid}`
      );
      setShowCopyMessage(true);
    } catch (err) {
      console.error("Failed to copy: ", err);
    }
  };

  const handleFile = (data) => {
    window.open(`/showFiles/${data}`, "_blank");
  };

  const transformDate = (date) => {
    const dateObj = new Date(date);
    const day = dateObj.getDate();
    const monthNames = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const month = monthNames[dateObj.getMonth()];
    const year = dateObj.getFullYear();
    let dayWithSuffix;
    if (day === 11 || day === 12 || day === 13) dayWithSuffix = day + "th";
    else {
      switch (day % 10) {
        case 1: dayWithSuffix = day + "st"; break;
        case 2: dayWithSuffix = day + "nd"; break;
        case 3: dayWithSuffix = day + "rd"; break;
        default: dayWithSuffix = day + "th";
      }
    }
    return `${dayWithSuffix} ${month} ${year}`;
  };

  const fetchData = async () => {
    const response = await axios.post(
      `${BACKEND_URL}/en/getprojectdata`,
      { data: projid }
    );
    setProjdata(response.data);
    setPhotolist(response.data.photos || []);
    setskills(response.data.Skills || []);
    setstudents(response.data.Students || []);
    setKey(response.data.Likes);
  };

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projid]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Project"
        title={projdata?.Project_Name || "Project details"}
        description={projdata ? `${projdata.College || ""}` : "Loading project..."}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exit} className="rounded-full">
              <ArrowLeft className="h-4 w-4" /> Go back
            </Button>
            <Button variant="outline" size="sm" onClick={share} className="rounded-full">
              {showCopyMessage ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {showCopyMessage ? "Link copied" : "Copy link"}
            </Button>
          </>
        }
      />

      {!projdata ? (
        <Card>
          <CardContent className="space-y-3 pt-6">
            <Skeleton className="aspect-video w-full rounded-lg" />
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-4 w-full" />
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="bg-brand-gradient overflow-hidden border-0 text-white shadow-xl shadow-indigo-600/20">
            <div className="relative px-5 py-6 sm:px-7">
              <div
                className="pointer-events-none absolute inset-0 opacity-30"
                style={{
                  backgroundImage:
                    "radial-gradient(420px 180px at 85% 10%, rgba(255,255,255,0.35), transparent), radial-gradient(360px 200px at 10% 100%, rgba(255,255,255,0.18), transparent)",
                }}
              />
              <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
                <Avatar className="h-16 w-16 shrink-0 ring-2 ring-white/40">
                  {projdata.photo && (
                    <AvatarImage
                      src={`${BACKEND_URL}/en/image/${projdata.photo}`}
                      alt="Project"
                    />
                  )}
                  <AvatarFallback className="bg-white/20 text-lg font-bold text-white">
                    {(projdata.Project_Name || "P").slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display truncate text-xl font-bold tracking-tight sm:text-2xl">
                    {projdata.Project_Name}
                  </h2>
                  <p className="mt-0.5 truncate text-sm text-white/80">{projdata.College}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Badge className="border-white/25 bg-white/15 text-white hover:bg-white/20">
                      {projdata.Domain}
                    </Badge>
                    <Badge className="border-white/25 bg-white/15 text-white hover:bg-white/20">
                      <Heart className="mr-1 h-3 w-3" /> {projdata.Likes} Likes
                    </Badge>
                    <Badge className="border-white/25 bg-white/15 text-white hover:bg-white/20">
                      <CalendarDays className="mr-1 h-3 w-3" />
                      {transformDate(new Date(projdata.Date))}
                    </Badge>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    onClick={() => handleFile(projdata.File ? projdata.File : "65e557edd218d5da2e19a9de")}
                    className="rounded-full bg-white text-indigo-700 shadow-lg hover:bg-white/90"
                    size="sm"
                  >
                    <FolderOpen className="h-4 w-4" /> Open files
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={share}
                    className="rounded-full border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  >
                    {showCopyMessage ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
                    Share
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="card-lift lg:col-span-3">
              <CardHeader className="flex flex-row items-center gap-3 space-y-0">
                <span className="bg-brand-gradient grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white shadow-lg shadow-indigo-600/25">
                  <PlayCircle className="h-5 w-5" />
                </span>
                <div>
                  <CardTitle className="font-display text-base">Preview</CardTitle>
                  <CardDescription>Demo video and photos attached to this project</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="overflow-hidden rounded-xl border bg-black">
                  {projdata.Video ? (
                    <SafeVideo
                      src={`${BACKEND_URL}/en/image/${projdata.Video}`}
                      className="aspect-video w-full"
                    />
                  ) : (
                    <img src="/Plogo.png" alt="No video attached" className="aspect-video w-full object-contain" />
                  )}
                </div>
                {photolist.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {photolist.map((photo, index) => (
                      <SafeImage
                        key={index}
                        src={`${BACKEND_URL}/en/image/${photo}`}
                        alt={`Project attachment ${index + 1}`}
                        loading="lazy"
                        className="card-lift h-28 w-full rounded-lg border object-cover"
                      />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="card-lift lg:col-span-2">
              <CardContent className="space-y-4 pt-6">
                <Tabs defaultValue="overview">
                  <TabsList className="grid w-full grid-cols-3 rounded-full">
                    <TabsTrigger value="overview" className="rounded-full">
                      <FileText className="mr-1 h-3.5 w-3.5" /> Overview
                    </TabsTrigger>
                    <TabsTrigger value="tech" className="rounded-full">
                      <Cpu className="mr-1 h-3.5 w-3.5" /> Tech
                    </TabsTrigger>
                    <TabsTrigger value="team" className="rounded-full">
                      <Users className="mr-1 h-3.5 w-3.5" /> Team
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="overview" className="space-y-3 pt-4">
                    <p className="text-sm leading-relaxed">{projdata.Description}</p>
                    <Separator />
                    <div className="flex flex-wrap gap-2">
                      <Badge>{projdata.Domain}</Badge>
                      {skills.slice(0, 4).map((s, i) => (
                        <Badge key={i} variant="secondary">{s}</Badge>
                      ))}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleFile(projdata.File ? projdata.File : "65e557edd218d5da2e19a9de")}
                      className="rounded-full"
                    >
                      <FolderOpen className="h-4 w-4" /> Open files
                    </Button>
                  </TabsContent>
                  <TabsContent value="tech" className="pt-4">
                    <p className="mb-2 text-sm font-medium">Technologies used</p>
                    <div className="flex flex-wrap gap-2">
                      {skills.length > 0 ? skills.map((s, i) => <Badge key={i} variant="secondary">{s}</Badge>)
                        : <span className="text-sm text-muted-foreground">None listed</span>}
                    </div>
                  </TabsContent>
                  <TabsContent value="team" className="space-y-2 pt-4">
                    <p className="text-sm font-medium">Students worked</p>
                    {students.length > 0 ? students.map((student, index) => (
                      <button
                        key={index}
                        onClick={() => handlestuclick(student.id)}
                        className="card-lift block w-full rounded-lg border bg-card px-3 py-2.5 text-left text-sm font-medium hover:border-primary/40"
                      >
                        <span className="flex items-center gap-2">
                          <span className="bg-brand-gradient grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white">
                            {(student.stuname || "S").slice(0, 2).toUpperCase()}
                          </span>
                          {student.stuname}
                        </span>
                      </button>
                    )) : <span className="text-sm text-muted-foreground">No team listed</span>}
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
