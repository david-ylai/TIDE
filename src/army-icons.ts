import {createElement,Crown,Shield,Swords,BowArrow,ChessKnight,MoveUpRight,Coins,Mountain,ZoomIn,ZoomOut,Scan} from "lucide";
import type { TrialIcon } from "./idlearmy/trial/screen";

const icons={shield:Shield,swordsman:Swords,spearman:MoveUpRight,archer:BowArrow,cavalry:ChessKnight,
  Crown,Coins,Mountain,ZoomIn,ZoomOut,Scan};
export const armyIcon:TrialIcon=key=>createElement(icons[key],{width:18,height:18,"aria-hidden":"true"}).outerHTML;
