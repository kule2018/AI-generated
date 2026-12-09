/**
 * 回测控制器
 */

import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BacktestService, BacktestRequest } from './backtest.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';
import { PermissionsGuard } from '../../common/guards/permissions.guard.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';

@ApiTags('策略回测')
@Controller('backtest')
@UseGuards(AuthGuard, PermissionsGuard)
@ApiBearerAuth()
export class BacktestController {
  constructor(private readonly backtestService: BacktestService) {}

  @Post('run')
  @Permissions('quotes:read')
  @ApiOperation({ summary: '运行策略回测(ma_cross / momentum)' })
  run(@Body() dto: BacktestRequest) {
    return this.backtestService.run(dto);
  }
}
