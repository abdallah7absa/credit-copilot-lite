import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes } from '@nestjs/swagger';
import { z } from 'zod';
import { ApplicationService } from '../application/application.service.js';
import { ApprovalService, type Actor } from '../application/approval.service.js';
import { AssessmentService } from '../application/assessment.service.js';
import { CurrentUser, OFFICERS, Roles } from './auth.js';
import { ApiZodBody, ZodBody } from './validation.js';

const approveSchema = z.object({ comment: z.string().trim().max(1000).default('') });
const rejectSchema = z.object({
  comment: z.string().trim().min(3).max(1000),
  clause: z
    .string()
    .trim()
    .regex(/^(CP|PM|PS|C)-\d+(\.\d+)?$/, 'Name the clause that was not met, such as CP-3.5'),
});

@ApiBearerAuth()
@Controller()
export class AssessmentController {
  constructor(
    @Inject(ApplicationService) private readonly applications: ApplicationService,
    @Inject(AssessmentService) private readonly assessments: AssessmentService,
    @Inject(ApprovalService) private readonly approvals: ApprovalService,
  ) {}

  @Get('applications')
  listApplications() {
    return this.applications.list();
  }

  @Post('applications')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  submit(
    @UploadedFile() file: { buffer: Buffer; mimetype: string } | undefined,
    @CurrentUser() user: Actor,
  ) {
    // The size limit is set on the module; here the type is checked by header and content.
    const isPdf =
      file?.mimetype === 'application/pdf' && file.buffer.subarray(0, 5).toString() === '%PDF-';
    if (!file || !isPdf) throw new BadRequestException('Upload one PDF file');
    return this.applications.submit(file.buffer, user.username);
  }

  @HttpCode(200)
  @Post('applications/:id/assess')
  async assess(
    @Param('id') id: string,
    @CurrentUser() user: Actor,
    @Req() request: { requestId: string },
  ) {
    const created = await this.assessments.assessApplication(id, user.username, request.requestId);
    return this.approvals.get(created.id);
  }

  @Get('assessments')
  list() {
    return this.approvals.list();
  }

  @Get('assessments/:id')
  get(@Param('id') id: string) {
    return this.approvals.get(id);
  }

  @Roles(...OFFICERS)
  @HttpCode(200)
  @Post('assessments/:id/approve')
  @ApiZodBody(approveSchema)
  approve(
    @Param('id') id: string,
    @Body(new ZodBody(approveSchema)) body: z.infer<typeof approveSchema>,
    @CurrentUser() user: Actor,
  ) {
    return this.approvals.approve(id, user, body.comment);
  }

  @Roles(...OFFICERS)
  @HttpCode(200)
  @Post('assessments/:id/reject')
  @ApiZodBody(rejectSchema)
  reject(
    @Param('id') id: string,
    @Body(new ZodBody(rejectSchema)) body: z.infer<typeof rejectSchema>,
    @CurrentUser() user: Actor,
  ) {
    return this.approvals.reject(id, user, body.comment, body.clause);
  }

  @Roles(...OFFICERS)
  @HttpCode(200)
  @Post('assessments/:id/issue')
  issue(@Param('id') id: string) {
    return this.approvals.issue(id);
  }
}
