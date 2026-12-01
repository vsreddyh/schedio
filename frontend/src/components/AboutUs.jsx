import { Link } from "react-router-dom";
import { Mail, Target, Workflow, Users, ArrowRight } from "lucide-react";
import { Brand, PageHeader } from "./brand";
import { ThemeToggle } from "./theme-toggle";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "./ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { useCoverStatus } from "./ui/cover-status";
import { BACKEND_URL } from "../lib/backend";

const team = ["Nithin", "Vishnu", "Hrishita", "Naga Sai", "Florence", "Sanjeeva"];

const sections = [
    {
        icon: Target,
        title: "Our Mission",
        body: "At Schedio, we are on a mission to revolutionize project collaboration. We strive to empower individuals and teams to unleash their creativity by providing a user-friendly and efficient platform for uploading, managing, and collaborating on projects.",
    },
    {
        icon: Workflow,
        title: "How It Works",
        body: "Schedio simplifies the project management process. Upload your projects, collaborate with team members, and achieve your goals seamlessly. Our platform offers advanced tools and features designed to enhance your project management experience.",
    },
];

const AboutUs = ({ embedded = false }) => {
    const MainTag = embedded ? "div" : "main";
    // Stall watchdog for the shared team photo: drives AvatarImage
    // visibility through showCover so Radix keeps toggling the fallback
    // correctly (a plain <img> here breaks the Avatar context). Status comes
    // from Radix's own loading callback; the timer covers hangs.
    const { showCover, markCoverLoaded, markCoverFailed } = useCoverStatus(
        `${BACKEND_URL}/en/image/65e55060fbd8d3ee2b6f1045`
    );
    return (
        <div className={embedded ? "space-y-6" : "flex min-h-screen flex-col bg-background"}>
            {!embedded && (
                <header className="glass sticky top-0 z-40 border-b border-border/60">
                    <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
                        <Brand />
                        <div className="flex items-center gap-1.5">
                            <ThemeToggle />
                            <Button variant="ghost" size="sm" asChild className="rounded-full">
                                <Link to="/">Back to home</Link>
                            </Button>
                        </div>
                    </div>
                </header>
            )}
            <MainTag className={embedded ? "" : "mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12"}>
                <PageHeader
                    eyebrow="About Schedio"
                    title="Talent you can verify"
                    description="We connect students, colleges and recruiters around real, explorable project work."
                    backTo={embedded ? undefined : "/"}
                    actions={
                        embedded ? undefined : (
                            <Button asChild className="rounded-full">
                                <Link to="/wru">Get started <ArrowRight className="h-4 w-4" /></Link>
                            </Button>
                        )
                    }
                />
                <div className="mb-4 flex justify-start">
                    <Badge variant="secondary" className="rounded-full">Our story</Badge>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                    {sections.map((s) => (
                        <Card key={s.title} className="card-lift rounded-2xl border-border/70 shadow-lg shadow-indigo-600/[0.05]">
                            <CardHeader>
                                <div className="bg-brand-gradient mb-2 grid h-10 w-10 place-items-center rounded-xl text-white shadow-lg shadow-indigo-600/25">
                                    <s.icon className="h-5 w-5" />
                                </div>
                                <CardTitle className="font-display text-lg">{s.title}</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <CardDescription className="leading-relaxed">{s.body}</CardDescription>
                            </CardContent>
                        </Card>
                    ))}
                </div>

                <Card className="card-lift mt-4 rounded-2xl border-border/70">
                    <CardHeader>
                        <div className="mb-2 grid h-10 w-10 place-items-center rounded-xl bg-primary/10">
                            <Users className="h-5 w-5 text-primary" />
                        </div>
                        <CardTitle className="font-display text-lg">Meet our team</CardTitle>
                        <CardDescription>Built by engineers, for engineers.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
                            {team.map((name) => (
                                <div key={name} className="flex flex-col items-center gap-2 text-center">
                                    <Avatar className="h-16 w-16 ring-2 ring-primary/15">
                                        {showCover ? (
                                            <AvatarImage
                                                src={`${BACKEND_URL}/en/image/65e55060fbd8d3ee2b6f1045`}
                                                alt={`Team Member: ${name}`}
                                                onLoadingStatusChange={(status) => {
                                                    if (status === "loaded") markCoverLoaded();
                                                    else if (status === "error") markCoverFailed();
                                                }}
                                            />
                                        ) : null}
                                        <AvatarFallback className="bg-brand-gradient font-semibold text-white">{name.slice(0, 2).toUpperCase()}</AvatarFallback>
                                    </Avatar>
                                    <p className="text-sm font-medium">{name}</p>
                                </div>
                            ))}
                        </div>
                    </CardContent>
                </Card>

                <Card className="mt-4 rounded-2xl border-border/70 bg-muted/40">
                    <CardContent className="flex flex-col items-center gap-3 p-6 text-center sm:flex-row sm:justify-between sm:text-left">
                        <div>
                            <h3 className="font-display font-semibold">Contact us</h3>
                            <p className="text-sm text-muted-foreground">
                                Questions or feedback? We&apos;d love to hear from you.
                            </p>
                        </div>
                        <Button variant="outline" asChild className="rounded-full">
                            <a href="mailto:teamschedio@gmail.com">
                                <Mail className="h-4 w-4" />
                                teamschedio@gmail.com
                            </a>
                        </Button>
                    </CardContent>
                </Card>
            </MainTag>
        </div>
    );
};

export default AboutUs;
