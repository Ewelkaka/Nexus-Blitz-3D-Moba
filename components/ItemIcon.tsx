import React from 'react';
import {
  Sword, Swords, Shield, Zap, Flame, Heart, Star, Gem, Crown, Sparkles,
  Droplet, Droplets, Wind, Axe, Ghost, Target, Sun, Moon, Eye, Skull,
  Crosshair, Footprints, HelpCircle,
} from 'lucide-react';

// Shared item icon renderer (shop, inventory, scoreboard read the same map).
const MAP: Record<string, React.ReactNode> = {
  Sword: <Sword className="w-full h-full" />,
  Swords: <Swords className="w-full h-full" />,
  Shield: <Shield className="w-full h-full" />,
  Zap: <Zap className="w-full h-full" />,
  Flame: <Flame className="w-full h-full" />,
  Heart: <Heart className="w-full h-full" />,
  Star: <Star className="w-full h-full" />,
  Gem: <Gem className="w-full h-full" />,
  Crown: <Crown className="w-full h-full" />,
  Sparkles: <Sparkles className="w-full h-full" />,
  Droplet: <Droplet className="w-full h-full" />,
  Droplets: <Droplets className="w-full h-full" />,
  Wind: <Wind className="w-full h-full" />,
  Axe: <Axe className="w-full h-full" />,
  Dagger: <Axe className="w-full h-full" />,
  Hammer: <Axe className="w-full h-full" />,
  Ghost: <Ghost className="w-full h-full" />,
  Target: <Target className="w-full h-full" />,
  Sun: <Sun className="w-full h-full" />,
  Moon: <Moon className="w-full h-full" />,
  Eye: <Eye className="w-full h-full" />,
  Skull: <Skull className="w-full h-full" />,
  Crosshair: <Crosshair className="w-full h-full" />,
  Footprints: <Footprints className="w-full h-full" />,
};

export const ItemIcon: React.FC<{ icon: string; className?: string }> = ({ icon, className }) => (
  <div className={className ?? 'w-6 h-6'}>
    {MAP[icon] ?? <HelpCircle className="w-full h-full" />}
  </div>
);
