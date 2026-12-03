using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Meetly.Repository.Migrations
{
    /// <inheritdoc />
    public partial class AddFinalSlots : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "FinalSlots",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    EventId = table.Column<Guid>(type: "uuid", nullable: false),
                    Order = table.Column<int>(type: "integer", nullable: false),
                    IsBackup = table.Column<bool>(type: "boolean", nullable: false),
                    StartDate = table.Column<DateOnly>(type: "date", nullable: true),
                    EndDate = table.Column<DateOnly>(type: "date", nullable: true),
                    DayOfWeek = table.Column<short>(type: "smallint", nullable: true),
                    StartTime = table.Column<TimeOnly>(type: "time without time zone", nullable: true),
                    EndTime = table.Column<TimeOnly>(type: "time without time zone", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FinalSlots", x => x.Id);
                    table.CheckConstraint("CK_FinalSlots_Dates", "(\"StartDate\" IS NOT NULL AND \"EndDate\" IS NOT NULL AND \"DayOfWeek\" IS NULL AND \"StartDate\" <= \"EndDate\" AND (\"StartTime\" IS NULL OR \"StartDate\" = \"EndDate\"))\nOR (\"StartDate\" IS NULL AND \"EndDate\" IS NULL AND \"DayOfWeek\" IS NOT NULL AND \"DayOfWeek\" BETWEEN 0 AND 6 AND \"StartTime\" IS NOT NULL)");
                    table.CheckConstraint("CK_FinalSlots_Time", "(\"StartTime\" IS NULL AND \"EndTime\" IS NULL) OR (\"StartTime\" IS NOT NULL AND \"EndTime\" IS NOT NULL AND \"StartTime\" < \"EndTime\")");
                    table.ForeignKey(
                        name: "FK_FinalSlots_Events_EventId",
                        column: x => x.EventId,
                        principalTable: "Events",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_FinalSlots_EventId_Order",
                table: "FinalSlots",
                columns: new[] { "EventId", "Order" },
                unique: true);

            migrationBuilder.Sql("""
                INSERT INTO "FinalSlots"
                    ("Id", "EventId", "Order", "IsBackup", "StartDate", "EndDate", "DayOfWeek", "StartTime", "EndTime")
                SELECT "Id", "Id", 1, FALSE, "FinalDate", "FinalDate", "FinalDayOfWeek", "FinalStartTime", "FinalEndTime"
                FROM "Events"
                WHERE "Status" = 2 AND "FinalStartTime" IS NOT NULL AND "FinalEndTime" IS NOT NULL
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "FinalSlots");
        }
    }
}
