import { Injectable } from '@nestjs/common';

@Injectable()
export class GameService {
  getConfig() {
    return {
      minLongSide: 28,
      maxLongSide: 40,
      cropPadding: 0.03,
      alphaThreshold: 10,
      fillThreshold: 0.12,
      backgroundTolerance: 30,
      importanceThreshold: 0.34,
    };
  }

  getDesignNotes() {
    return {
      loop: [
        '上傳圖片後先估計背景與主體輪廓',
        '依主體框與細節自動決定箭頭網格密度',
        '以區塊覆蓋率保留主體形狀，再渲染箭頭色塊',
      ],
      nextSteps: [
        '可加入更精準的去背或邊緣偵測',
        '可把目前的輪廓結果接回真正的關卡規則',
        '可加入排行榜與限時挑戰',
      ],
    };
  }
}
