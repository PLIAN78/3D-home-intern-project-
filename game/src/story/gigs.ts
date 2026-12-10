import { BUSINESSES, PORTS, STATION_ACCESS, V6_BUILDINGS } from "../world/v6";
import { PONDS } from "../world/campus";
import { LANDMARKS } from "../world/map";
import { SHAWARMA_DOOR } from "../world/owawa";
import { SUMMIT } from "../world/wilds";
import { BASKET_HOMES, KITE, LOCAL_REACH, localById, SUITCASE } from "./locals";
import { LOST_BEAR, MALL_STORES } from "../world/mall";
import type { V2 } from "../world/map";
import { CAMP_HOST, CAMPFIRE } from "../world/wilds";

/**
 * Side jobs handed out by Owawa's businesses, the mall's info desk and the
 * Pine Hollow camp host: walk
 * (or drive) to each step's spot in turn; the last step is back with whoever
 * gave you the job, and pays.
 */
export interface GigStep {
  at: V2;
  radius: number;
  /** While heading there. */
  hint: string;
  /** Toast when you arrive. */
  done: string;
  /** Instead of a place: this many different mall shops visited. */
  visits?: number;
  /** Instead of a place: this many of the ribboned campground trees chopped down. */
  chops?: number;
  /** Something lying at the spot to pick up (drawn there while this is the step you're on). */
  item?: "suitcase" | "kite";
}
export interface Gig { id: string; title: string; giver: string; reward: number; steps: GigStep[] }

const door = (id: string) => BUSINESSES.find((b) => b.id === id)!.door;
const spot = (id: string) => MALL_STORES.find((s) => s.id === id)!.spot;
const quay = PORTS.find((p) => p.id === "river")!.shore;
const station = (id: string) => STATION_ACCESS.find((a) => a.id === id)!.exit;
const local = (id: string) => localById(id)!.at;
/** The Energy Research Centre, on the university campus. */
const erc = V6_BUILDINGS.find((b) => b.id === "erc")!.door!;

export const GIGS: Gig[] = [
  {
    id: "patrol", title: "Community patrol", giver: "police", reward: 250, steps: [
      { at: quay, radius: 12, hint: "Check on Owawa River Quay", done: "All quiet at the quay. Report back to Division 1." },
      { at: door("police"), radius: 4, hint: "Report back to Owawa Police, Division 1", done: "Patrol report filed." },
    ],
  },
  { id: "courier-realty", title: "Courier: documents", giver: "jobs", reward: 120, steps: [{ at: door("realty"), radius: 4, hint: "Deliver the documents to Owawa Realty", done: "Documents signed for at Owawa Realty." }] },
  { id: "courier-mall", title: "Courier: parcel", giver: "jobs", reward: 220, steps: [{ at: spot("mall-desk"), radius: 3, hint: "Take the parcel to the info desk in Ridge Centre Mall", done: "Parcel delivered to Ridge Centre." }] },
  {
    id: "mall-bear", title: "Lost teddy bear", giver: "mall-desk", reward: 150, steps: [
      { at: LOST_BEAR, radius: 2.2, hint: "Find the lost teddy bear (someone saw it in Home + Garden)", done: "Found the teddy bear behind the planters." },
      { at: spot("mall-desk"), radius: 3, hint: "Bring the bear back to the info desk", done: "A very happy kid." },
    ],
  },
  {
    id: "mall-walker", title: "Mall walker survey", giver: "mall-desk", reward: 200, steps: [
      { at: spot("mall-desk"), radius: 0, visits: 4, hint: "Visit four different shops in the mall", done: "Survey complete: four shops visited." },
      { at: spot("mall-desk"), radius: 3, hint: "Hand the survey in at the info desk", done: "Survey handed in." },
    ],
  },
  {
    id: "mall-food", title: "Food court run", giver: "mall-desk", reward: 90, steps: [
      { at: spot("mall-noodles"), radius: 2.8, hint: "Collect a lunch order at the Noodle Bar", done: "Lunch order collected." },
      { at: spot("mall-security"), radius: 2.8, hint: "Take the lunch to Mall Security", done: "Lunch delivered to Mall Security." },
    ],
  },
  {
    id: "camp-firewood", title: "Firewood for Pine Hollow", giver: "camp", reward: 180, steps: [
      { at: CAMPFIRE, radius: 0, chops: 4, hint: "Chop down four of the trees marked with orange ribbons", done: "That's a good load of firewood." },
      { at: CAMP_HOST, radius: 3.5, hint: "Tell the camp host at Pine Hollow the wood is ready", done: "The campfire is stocked for the week." },
    ],
  },

  // ── Locals around the map (locals.ts): talk to them to take these. ──
  {
    id: "lost-luggage", title: "Lost luggage", giver: "dev", reward: 220, steps: [
      { at: SUITCASE, radius: 4, item: "suitcase", hint: "Find the suitcase that fell off a baggage cart at the south end of the runway", done: "Found the suitcase. It has a FRAGILE sticker on it." },
      { at: local("dev"), radius: LOCAL_REACH, hint: "Bring the suitcase back to Dev at Airport Station", done: "Dev: You just saved somebody's holiday." },
    ],
  },
  {
    id: "rail-loop", title: "Stamp the rail card", giver: "otto", reward: 300, steps: [
      { at: station("centre"), radius: 8, hint: "Ride the Owawa Express to Ridge Centre Station and step off", done: "Stamped: Ridge Centre." },
      { at: station("university"), radius: 8, hint: "Ride on to University Station", done: "Stamped: University." },
      { at: station("south"), radius: 8, hint: "Ride on to South Commons Station", done: "Stamped: South Commons. The card is full." },
      { at: local("otto"), radius: LOCAL_REACH, hint: "Take the stamped card back to Otto at Heron Lake Station", done: "Otto: Every station! This one's going in a frame." },
    ],
  },
  {
    id: "gig-posters", title: "Posters for Leo's show", giver: "leo", reward: 260, steps: [
      { at: station("owawa"), radius: 8, hint: "Put up a poster for Leo's show at Owawa Quay Station", done: "Poster up at Owawa Quay Station." },
      { at: quay, radius: 10, hint: "Put up a poster at the Owawa River Quay", done: "Poster up at the quay." },
      { at: SHAWARMA_DOOR, radius: 4, hint: "Put the last poster in the window of Owawa Shawarma", done: "Last poster up. The shawarma cook says he'll come." },
      { at: local("leo"), radius: LOCAL_REACH, hint: "Tell Leo in Owawa Square that the posters are up", done: "Leo: Then I'd better practise." },
    ],
  },
  {
    id: "creek-samples", title: "Creek samples", giver: "okafor", reward: 220, steps: [
      { at: PONDS[0][0], radius: 8, hint: "Take a water sample at the Laurel Creek pond on campus", done: "Sample one: bottled and labelled." },
      { at: PONDS[1][0], radius: 8, hint: "Take a second sample at the pond on south campus", done: "Sample two: a bit greener than the first." },
      { at: erc, radius: 4, hint: "Drop the samples off at the Energy Research Centre", done: "Samples are in the lab fridge at the Energy Research Centre." },
    ],
  },
  {
    id: "summit", title: "The view from the top", giver: "noor", reward: 260, steps: [
      { at: SUMMIT, radius: 12, hint: "Climb to the top of Mount Tamarack", done: "The whole region from up here: the lake, the city, the campus." },
      { at: local("noor"), radius: LOCAL_REACH, hint: "Tell Noor about the view, back at Pine Hollow", done: "Noor: Told you it was worth the climb." },
    ],
  },
  {
    id: "welcome-baskets", title: "Welcome baskets", giver: "june", reward: 240, steps: [
      { at: [LANDMARKS.shop.position[0] - 22, LANDMARKS.shop.position[1] - 14], radius: 5, hint: "Pick up two welcome baskets at the Ridge Corner Market", done: "Two baskets: muffins, jam and a card signed by the street." },
      { at: BASKET_HOMES[0].at, radius: 5, hint: `Leave a basket at ${BASKET_HOMES[0].label}`, done: "Basket left on the porch." },
      { at: BASKET_HOMES[1].at, radius: 5, hint: `Leave the other at ${BASKET_HOMES[1].label}`, done: "Both baskets delivered." },
      { at: local("june"), radius: LOCAL_REACH, hint: "Let June know, on Fieldstone Avenue", done: "June: They'll know everyone's name by Friday." },
    ],
  },
  {
    id: "kite", title: "Kite rescue", giver: "tess", reward: 200, steps: [
      { at: KITE, radius: 4, item: "kite", hint: "Find the kite that blew across the river to Riverside Beach", done: "Got the kite. Only one string snapped." },
      { at: local("tess"), radius: LOCAL_REACH, hint: "Bring the kite back to Tess at Meadows Beach", done: "Tess: The kid who lost it is going to be thrilled." },
    ],
  },
  {
    id: "laptop", title: "The forgotten laptop", giver: "ravi", reward: 180, steps: [
      { at: spot("mall-security"), radius: 2.8, hint: "Collect Ravi's laptop from Mall Security in Ridge Centre Mall", done: "Mall Security hands over a laptop covered in stickers." },
      { at: local("ravi"), radius: LOCAL_REACH, hint: "Bring the laptop to Ravi at South Commons Station", done: "Ravi: My whole presentation is on that. Thank you!" },
    ],
  },
];

export const gigById = (id: string) => GIGS.find((g) => g.id === id);
