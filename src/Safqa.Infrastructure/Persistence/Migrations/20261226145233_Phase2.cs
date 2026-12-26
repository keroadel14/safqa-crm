using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Safqa.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class Phase2 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "RejectedAt",
                table: "Quotes",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RejectedBy",
                table: "Quotes",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RejectionReason",
                table: "Quotes",
                type: "text",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Tasks_DealId",
                table: "Tasks",
                column: "DealId");

            migrationBuilder.CreateIndex(
                name: "IX_Tasks_LeadId",
                table: "Tasks",
                column: "LeadId");

            migrationBuilder.CreateIndex(
                name: "IX_Tasks_OrganizationId_State_DueAt",
                table: "Tasks",
                columns: new[] { "OrganizationId", "State", "DueAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Quotes_OrganizationId_Status_CreatedAt",
                table: "Quotes",
                columns: new[] { "OrganizationId", "Status", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_QuoteLines_ProductId",
                table: "QuoteLines",
                column: "ProductId");

            migrationBuilder.CreateIndex(
                name: "IX_Leads_OrganizationId_Source",
                table: "Leads",
                columns: new[] { "OrganizationId", "Source" });

            migrationBuilder.CreateIndex(
                name: "IX_Leads_OrganizationId_Status_CreatedAt",
                table: "Leads",
                columns: new[] { "OrganizationId", "Status", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Deals_CompanyId",
                table: "Deals",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_Deals_OrganizationId_Status_ClosedAt",
                table: "Deals",
                columns: new[] { "OrganizationId", "Status", "ClosedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Deals_PrimaryContactId",
                table: "Deals",
                column: "PrimaryContactId");

            migrationBuilder.CreateIndex(
                name: "IX_Contacts_CompanyId",
                table: "Contacts",
                column: "CompanyId");

            migrationBuilder.CreateIndex(
                name: "IX_Activities_DealId",
                table: "Activities",
                column: "DealId");

            migrationBuilder.CreateIndex(
                name: "IX_Activities_LeadId",
                table: "Activities",
                column: "LeadId");

            migrationBuilder.CreateIndex(
                name: "IX_Activities_OrganizationId_OccurredAt",
                table: "Activities",
                columns: new[] { "OrganizationId", "OccurredAt" });

            migrationBuilder.AddForeignKey(
                name: "FK_Activities_Deals_DealId",
                table: "Activities",
                column: "DealId",
                principalTable: "Deals",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_Activities_Leads_LeadId",
                table: "Activities",
                column: "LeadId",
                principalTable: "Leads",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_Contacts_Companies_CompanyId",
                table: "Contacts",
                column: "CompanyId",
                principalTable: "Companies",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_Deals_Companies_CompanyId",
                table: "Deals",
                column: "CompanyId",
                principalTable: "Companies",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_Deals_Contacts_PrimaryContactId",
                table: "Deals",
                column: "PrimaryContactId",
                principalTable: "Contacts",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_Deals_Stages_StageId",
                table: "Deals",
                column: "StageId",
                principalTable: "Stages",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_QuoteLines_Products_ProductId",
                table: "QuoteLines",
                column: "ProductId",
                principalTable: "Products",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_Quotes_Deals_DealId",
                table: "Quotes",
                column: "DealId",
                principalTable: "Deals",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_StageHistory_Deals_DealId",
                table: "StageHistory",
                column: "DealId",
                principalTable: "Deals",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_StageHistory_Stages_ToStageId",
                table: "StageHistory",
                column: "ToStageId",
                principalTable: "Stages",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Tasks_Deals_DealId",
                table: "Tasks",
                column: "DealId",
                principalTable: "Deals",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_Tasks_Leads_LeadId",
                table: "Tasks",
                column: "LeadId",
                principalTable: "Leads",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Activities_Deals_DealId",
                table: "Activities");

            migrationBuilder.DropForeignKey(
                name: "FK_Activities_Leads_LeadId",
                table: "Activities");

            migrationBuilder.DropForeignKey(
                name: "FK_Contacts_Companies_CompanyId",
                table: "Contacts");

            migrationBuilder.DropForeignKey(
                name: "FK_Deals_Companies_CompanyId",
                table: "Deals");

            migrationBuilder.DropForeignKey(
                name: "FK_Deals_Contacts_PrimaryContactId",
                table: "Deals");

            migrationBuilder.DropForeignKey(
                name: "FK_Deals_Stages_StageId",
                table: "Deals");

            migrationBuilder.DropForeignKey(
                name: "FK_QuoteLines_Products_ProductId",
                table: "QuoteLines");

            migrationBuilder.DropForeignKey(
                name: "FK_Quotes_Deals_DealId",
                table: "Quotes");

            migrationBuilder.DropForeignKey(
                name: "FK_StageHistory_Deals_DealId",
                table: "StageHistory");

            migrationBuilder.DropForeignKey(
                name: "FK_StageHistory_Stages_ToStageId",
                table: "StageHistory");

            migrationBuilder.DropForeignKey(
                name: "FK_Tasks_Deals_DealId",
                table: "Tasks");

            migrationBuilder.DropForeignKey(
                name: "FK_Tasks_Leads_LeadId",
                table: "Tasks");

            migrationBuilder.DropIndex(
                name: "IX_Tasks_DealId",
                table: "Tasks");

            migrationBuilder.DropIndex(
                name: "IX_Tasks_LeadId",
                table: "Tasks");

            migrationBuilder.DropIndex(
                name: "IX_Tasks_OrganizationId_State_DueAt",
                table: "Tasks");

            migrationBuilder.DropIndex(
                name: "IX_Quotes_OrganizationId_Status_CreatedAt",
                table: "Quotes");

            migrationBuilder.DropIndex(
                name: "IX_QuoteLines_ProductId",
                table: "QuoteLines");

            migrationBuilder.DropIndex(
                name: "IX_Leads_OrganizationId_Source",
                table: "Leads");

            migrationBuilder.DropIndex(
                name: "IX_Leads_OrganizationId_Status_CreatedAt",
                table: "Leads");

            migrationBuilder.DropIndex(
                name: "IX_Deals_CompanyId",
                table: "Deals");

            migrationBuilder.DropIndex(
                name: "IX_Deals_OrganizationId_Status_ClosedAt",
                table: "Deals");

            migrationBuilder.DropIndex(
                name: "IX_Deals_PrimaryContactId",
                table: "Deals");

            migrationBuilder.DropIndex(
                name: "IX_Contacts_CompanyId",
                table: "Contacts");

            migrationBuilder.DropIndex(
                name: "IX_Activities_DealId",
                table: "Activities");

            migrationBuilder.DropIndex(
                name: "IX_Activities_LeadId",
                table: "Activities");

            migrationBuilder.DropIndex(
                name: "IX_Activities_OrganizationId_OccurredAt",
                table: "Activities");

            migrationBuilder.DropColumn(
                name: "RejectedAt",
                table: "Quotes");

            migrationBuilder.DropColumn(
                name: "RejectedBy",
                table: "Quotes");

            migrationBuilder.DropColumn(
                name: "RejectionReason",
                table: "Quotes");
        }
    }
}
