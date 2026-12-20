import fs from 'fs';
import path from 'path';

// React Navigation throws at startup when one navigator holds two screens with
// the same name, so a merge that keeps both copies crashes the app on launch.
describe('App stack screens', () => {
  it('registers each Stack.Screen name once', () => {
    const source = fs.readFileSync(
      path.join(__dirname, '..', '..', 'App.tsx'),
      'utf8'
    );
    const names = [...source.matchAll(/<Stack\.Screen\s+name="([^"]+)"/g)].map(
      (match) => match[1]
    );
    const duplicates = names.filter(
      (name, index) => names.indexOf(name) !== index
    );
    expect([...new Set(duplicates)]).toEqual([]);
  });

  it('registers each Tab.Screen name once', () => {
    const source = fs.readFileSync(
      path.join(__dirname, '..', '..', 'App.tsx'),
      'utf8'
    );
    const names = [...source.matchAll(/<Tab\.Screen\s+name="([^"]+)"/g)].map(
      (match) => match[1]
    );
    const duplicates = names.filter(
      (name, index) => names.indexOf(name) !== index
    );
    expect([...new Set(duplicates)]).toEqual([]);
  });
});
