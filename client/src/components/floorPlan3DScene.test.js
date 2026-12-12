import { describe, expect, it } from 'vitest';
import { buildStations } from './floorPlan3DScene';

describe('3D floor plan station coordinates', () => {
  const bags = Array.from({length:20}, (_,i)=>({bag_number:i+1}));
  it('mirrors the existing 2D compact and comfort grid', () => {
    for(const clearance of [3,6]){
      const stations = buildStations(bags,10,50,clearance,70);
      const columns = Math.max(1,Math.floor(50/(3+clearance)));
      expect(stations).toHaveLength(10);
      stations.forEach((station,index)=>{
        expect(station.number).toBe(index+1);
        expect(station.left).toBe((index%columns)*(3+clearance)+clearance);
        expect(station.top).toBe(Math.floor(index/columns)*(8+clearance)+clearance);
        expect(station.x).toBe(station.left+1.5);
        expect(station.z).toBe(station.top+4);
      });
    }
  });
  it('flags stations that cannot fit without inventing positions', () => {
    expect(buildStations(bags,2,2,6,5).every(s=>s.outside)).toBe(true);
  });
  it('renders no stations when no bags are configured', () => {
    expect(buildStations(bags,0,50,6,70)).toEqual([]);
  });
});
