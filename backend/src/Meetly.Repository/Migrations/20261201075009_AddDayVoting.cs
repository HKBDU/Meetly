using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Meetly.Repository.Migrations
{
    /// <inheritdoc />
    public partial class AddDayVoting : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<short>(
                name: "Granularity",
                table: "Events",
                type: "smallint",
                nullable: false,
                defaultValue: (short)1);

            migrationBuilder.CreateTable(
                name: "DayVotes",
                columns: table => new
                {
                    ParticipantId = table.Column<Guid>(type: "uuid", nullable: false),
                    EventId = table.Column<Guid>(type: "uuid", nullable: false),
                    Date = table.Column<DateOnly>(type: "date", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DayVotes", x => new { x.ParticipantId, x.EventId, x.Date });
                    table.ForeignKey(
                        name: "FK_DayVotes_EventParticipants_ParticipantId_EventId",
                        columns: x => new { x.ParticipantId, x.EventId },
                        principalTable: "EventParticipants",
                        principalColumns: new[] { "Id", "EventId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.AddCheckConstraint(
                name: "CK_Events_Granularity",
                table: "Events",
                sql: " \"Granularity\" = 1 OR (\"Granularity\" = 2 AND \"EventType\" = 1) ");

            migrationBuilder.CreateIndex(
                name: "IX_DayVotes_EventId_Date",
                table: "DayVotes",
                columns: new[] { "EventId", "Date" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DayVotes");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Events_Granularity",
                table: "Events");

            migrationBuilder.DropColumn(
                name: "Granularity",
                table: "Events");
        }
    }
}
