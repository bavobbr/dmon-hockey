import { PageHero, PageCta } from "@/components/layout/PageHero";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { UserCheck, Mail, Phone } from "lucide-react";
const organogramAsset = { url: "/images/club-organization-2026.png" };
const sportieveCelAsset = { url: "/images/sportieve-cel-medewerkers-2026-12.png" };
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import { BoardPageJsonLd } from "@/components/JsonLd";

const Board = () => {
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const { data: boardMembers } = useQuery({
    queryKey: ["board-members-full"],
    queryFn: async () => {
      const { data, error } = await supabase.from("board_members_public").select("*").order("order_index");

      if (error) throw error;
      return data || [];
    },
  });

  return (
    <>
      <PageHero label="Club" title="Bestuur, sportieve cel en medewerkers" lead="De mensen die D-mon Hockey elke week draaiende houden." />
    <div className="container mx-auto px-4 py-12 lg:py-16">
      <BoardPageJsonLd members={boardMembers || []} />
      <div className="max-w-6xl mx-auto">

        <div className="mb-8">
          <Card>
            <CardHeader>
              <CardTitle>Organisatiestructuur</CardTitle>
              <CardDescription>
                Onze club wordt geleid door een toegewijd bestuur van vrijwilligers die zich inzetten voor de
                ontwikkeling van hockey in onze gemeenschap.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground mb-6">
                Het bestuur komt maandelijks samen om clubactiviteiten, strategische planning en
                gemeenschapsbetrokkenheid te bespreken. Elk lid brengt unieke expertise mee om onze club te helpen
                groeien en bloeien.
              </p>
              <p className="text-muted-foreground mb-6">
                We zijn momenteel nog op zoek naar iemand met passie voor communicatie om ons te helpen met onze
                nieuwsbrief en aankondigingen in de media. Indien interesse stuur zeker een bericht!
              </p>

              {/* Organogram Image */}
              <div className="flex justify-center mb-6">
                <div className="max-w-md">
                  <img
                    src={organogramAsset.url}
                    alt="Organisatiestructuur D-mon Hockey Club"
                    loading="lazy"
                    className="w-full h-auto rounded-lg shadow-lg border"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {boardMembers?.map((member) => (
            <Card key={member.id} className="hover:shadow-lg transition-shadow">
              <CardContent className="p-6">
                <div className="flex flex-col items-center text-center gap-4">
                  {member.photo_url ? (
                    <img
                      src={member.photo_url ?? ''}
                      alt={member.name ?? ''}
                      loading="lazy"
                      className="w-24 h-24 object-cover rounded-full border"
                    />
                  ) : (
                    <div className="w-24 h-24 bg-muted rounded-full flex items-center justify-center text-muted-foreground text-xl font-semibold">
                      {member.name
                        ?.split(" ")
                        .map((n) => n[0])
                        .join("") || ""}
                    </div>
                  )}

                  <div>
                    <h3 className="font-semibold text-lg text-foreground">{member.name}</h3>
                    <p className="text-primary font-medium">{member.position}</p>

                    {member.bio && <p className="text-sm text-muted-foreground mt-2">{member.bio}</p>}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {(!boardMembers || boardMembers.length === 0) && (
          <div className="text-center py-12">
            <UserCheck className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground">Bestuursinformatie zal binnenkort beschikbaar zijn.</p>
          </div>
        )}

        {/* Medewerkers Section */}
        <div className="mt-12">
          <Card>
            <CardHeader>
              <CardTitle>Sportieve cel en Medewerkers</CardTitle>
              <CardDescription>
                Onze club steunt op gemotiveerde vrijwilligers in allerlei rollen om de dagdagelijkse werking te
                ondersteunen. Hier vind je de contactpersonen per domein. (klik op de afbeelding om te vergroten)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="ghost" aria-label="Vergroot het organigram van de sportieve cel en medewerkers" className="h-auto w-full p-0 hover:bg-transparent hover:opacity-90 hover:translate-y-0">
                    <img
                      src={sportieveCelAsset.url}
                      alt="Sportieve cel en Medewerkers D-mon Hockey Club"
                      loading="lazy"
                      className="w-full h-auto rounded-lg shadow-lg border max-h-[600px] object-contain"
                    />
                  </Button>
                </DialogTrigger>
                <DialogContent aria-describedby={undefined} className="w-[calc(100%-2rem)] max-w-7xl max-h-[90dvh] p-2">
                  <DialogTitle className="sr-only">Sportieve cel en medewerkers</DialogTitle>
                  <div className="max-h-[85dvh] overflow-auto">
                    <img
                      src={sportieveCelAsset.url}
                      alt="Sportieve cel en Medewerkers D-mon Hockey Club (Vergroot)"
                      className="w-full min-w-[1000px] h-auto"
                    />
                  </div>
                </DialogContent>
              </Dialog>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
    </>
  );
};

export default Board;
