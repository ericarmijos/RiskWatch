const express = require("express");
const router = express.Router();

const controller = require("../controllers/notesController");

router.route("/")
    .get(controller.listNotes)
    .post(controller.addNote);

router.route("/:id")
    .get(controller.getNote)
    .put(controller.updateNote)
    .delete(controller.deleteNote);

module.exports = router;
