function createDefaultMembers() {
  return [
    { id: 'm-1', name: '一飛', color: 'ocean' },
    { id: 'm-2', name: '祐祐', color: 'terracotta' },
    { id: 'm-3', name: '議文', color: 'sage' },
    { id: 'm-4', name: 'SMALL', color: 'lavender' },
    { id: 'm-5', name: '小柔', color: 'rose' },
    { id: 'm-6', name: 'Jack', color: 'sand' }
  ];
}

function createDefaultItinerary() {
  return {
    title: '釜山6日親子慢遊',
    subtitle: 'BUSAN TRIP · 2026.04.06 — 04.11',
    members: createDefaultMembers(),
    updatedAt: new Date().toISOString(),
    days: [
      {
        id: 'day-1',
        dayNumber: 1,
        date: '4/06（二）',
        title: '抵達與入住',
        koreanTag: '해운대 · 광안리',
        accent: 'ocean',
        items: [
          {
            id: 'd1-i1',
            text: '21:40 抵達釜山金海機場（TW676）',
            time: '',
            category: 'transport',
            note: '',
            done: false
          },
          {
            id: 'd1-i2',
            text: '機場計程車 → 廣安里住宿',
            time: '',
            category: 'transport',
            note: '',
            done: false
          },
          {
            id: 'd1-i3',
            text: '機場計程車 → 海雲台住宿',
            time: '',
            category: 'transport',
            note: '',
            done: false
          },
          {
            id: 'd1-i4',
            text: '水邊最高豬肉湯飯',
            time: '',
            category: 'food',
            note: '',
            done: false
          },
          {
            id: 'd1-i5',
            text: '味贊王鹽烤肉',
            time: '',
            category: 'food',
            note: '',
            done: false
          }
        ]
      },
      {
        id: 'day-2',
        dayNumber: 2,
        date: '4/07（三）',
        title: '海雲台・青沙浦',
        koreanTag: '해운대 · 청사포',
        accent: 'sky',
        items: [
          {
            id: 'd2-i1',
            text: '海雲台市場小吃',
            time: '',
            category: 'food',
            note: '',
            done: false
          },
          {
            id: 'd2-i2',
            text: 'SEA LIFE 水族館',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd2-i3',
            text: 'X the Sky 觀景台',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd2-i4',
            text: '天空膠囊列車（尾浦－青沙浦）',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd2-i5',
            text: '青沙浦平交道',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd2-i6',
            text: '青沙浦天空步道',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd2-i7',
            text: '海岸列車',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd2-i8',
            text: 'Diart 麵包',
            time: '',
            category: 'cafe',
            note: '',
            done: false
          },
          {
            id: 'd2-i9',
            text: '自然島鹽麵包',
            time: '',
            category: 'food',
            note: '',
            done: false
          },
          {
            id: 'd2-i10',
            text: '大海鮑魚粥',
            time: '',
            category: 'food',
            note: '',
            done: false
          },
          {
            id: 'd2-i11',
            text: '老虎冰淇淋',
            time: '',
            category: 'cafe',
            note: '',
            done: false
          },
          {
            id: 'd2-i12',
            text: 'Club D Oasis 汗蒸幕',
            time: '',
            category: 'spot',
            note: '',
            done: false
          }
        ]
      },
      {
        id: 'day-3',
        dayNumber: 3,
        date: '4/08（四）',
        title: '甘川・松島・南浦',
        koreanTag: '감천 · 송도 · 남포',
        accent: 'terracotta',
        items: [
          {
            id: 'd3-i1',
            text: '甘川文化村',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd3-i2',
            text: 'Arte Museum 釜山',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd3-i3',
            text: '松島海上纜車',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd3-i4',
            text: '札嘎其帝王蟹',
            time: '',
            category: 'food',
            note: '',
            done: false
          },
          {
            id: 'd3-i5',
            text: '31cm 海鮮刀削麵',
            time: '',
            category: 'food',
            note: '',
            done: false
          },
          {
            id: 'd3-i6',
            text: 'BIFF 廣場',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd3-i7',
            text: '國際市場',
            time: '',
            category: 'spot',
            note: '',
            done: false
          }
        ]
      },
      {
        id: 'day-4',
        dayNumber: 4,
        date: '4/09（五）',
        title: '機張海岸線',
        koreanTag: '기장 해안',
        accent: 'sage',
        items: [
          {
            id: 'd4-i1',
            text: 'Skyline Luge 斜坡滑車',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd4-i2',
            text: '機張末家鮑魚粥',
            time: '',
            category: 'food',
            note: '',
            done: false
          },
          {
            id: 'd4-i3',
            text: 'CORALANI 海景咖啡',
            time: '',
            category: 'cafe',
            note: '',
            done: false
          },
          {
            id: 'd4-i4',
            text: '樂天 Outlet 東釜山店',
            time: '',
            category: 'shopping',
            note: '',
            done: false
          }
        ]
      },
      {
        id: 'day-5',
        dayNumber: 5,
        date: '4/10（六）',
        title: '廣安里慢活',
        koreanTag: '광안리 슬로우',
        accent: 'lavender',
        items: [
          {
            id: 'd5-i1',
            text: 'Allsunday 貝果',
            time: '',
            category: 'food',
            note: '',
            done: false
          },
          {
            id: 'd5-i2',
            text: 'Coffee & Bakery',
            time: '',
            category: 'cafe',
            note: '',
            done: false
          },
          {
            id: 'd5-i3',
            text: '廣安里海灘散步與夜景',
            time: '',
            category: 'relax',
            note: '',
            done: false
          },
          {
            id: 'd5-i4',
            text: '週六廣安里無人機秀',
            time: '',
            category: 'spot',
            note: '',
            done: false
          },
          {
            id: 'd5-i5',
            text: 'Nasari 食堂',
            time: '',
            category: 'food',
            note: '',
            done: false
          },
          {
            id: 'd5-i6',
            text: '安木豬肉湯飯',
            time: '',
            category: 'food',
            note: '',
            done: false
          },
          {
            id: 'd5-i7',
            text: '83獬豸- 燒烤',
            time: '',
            category: 'food',
            note: '',
            done: false
          }
        ]
      },
      {
        id: 'day-6',
        dayNumber: 6,
        date: '4/11（日）',
        title: '悠閒返程',
        koreanTag: '김해공항 귀국',
        accent: 'sand',
        items: [
          {
            id: 'd6-i1',
            text: 'Egg Drop 三明治',
            time: '',
            category: 'cafe',
            note: '',
            done: false
          },
          {
            id: 'd6-i2',
            text: 'DUPLIT 咖啡',
            time: '',
            category: 'cafe',
            note: '',
            done: false
          },
          {
            id: 'd6-i3',
            text: '搭乘金海機場巴士/計程車',
            time: '',
            category: 'transport',
            note: '',
            done: false
          },
          {
            id: 'd6-i4',
            text: '15:00 金海機場返程（TW675）',
            time: '',
            category: 'transport',
            note: '',
            done: false
          }
        ]
      }
    ]
  };
}

module.exports = { createDefaultItinerary, createDefaultMembers };
