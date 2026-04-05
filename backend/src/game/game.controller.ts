import { Controller, Get } from '@nestjs/common';
import { GameService } from './game.service';

@Controller('api/game')
export class GameController {
  constructor(private readonly gameService: GameService) {}

  @Get('config')
  getConfig() {
    return this.gameService.getConfig();
  }

  @Get('design')
  getDesignNotes() {
    return this.gameService.getDesignNotes();
  }
}
